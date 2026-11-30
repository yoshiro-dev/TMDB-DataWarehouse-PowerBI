'use strict';
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const crypto = require('node:crypto');
const { parseRecord, dateValid } = require('./extract');
const { TOP_GENRES } = require('./dataset');
const ROOT = __dirname;
const FEATURES = ['log_budget','runtime','runtime_missing','release_year','release_month','is_english','language_missing','genres_missing',...TOP_GENRES.map(g=>'genre_'+g)];
const period = y => y <= 2018 ? 'train' : y <= 2020 ? 'validation' : y <= 2023 ? 'test' : 'reserve';
const sigmoid = z => 1/(1+Math.exp(-Math.max(-40,Math.min(40,z))));
const logit = p => Math.log(Math.max(1e-6,Math.min(1-1e-6,p))/Math.max(1e-6,Math.min(1-1e-6,1-p)));
const mean = xs => xs.reduce((a,b)=>a+b,0)/xs.length;
function normalizeRows(rows, scaler) {
  return rows.map(r => vector(r,scaler.runtimeMedian).map((v,i)=>(v-scaler.means[i])/scaler.stds[i]));
}
function vector(r, median) {
  const genres = String(r.genres||'').split(',').map(s=>s.trim()).filter(Boolean);
  const runtime = Number(r.runtime);
  const validRuntime = runtime>0 && runtime<=600;
  const lang = String(r.original_language||'').trim();
  return [Math.log1p(Number(r.budget)),validRuntime?runtime:median,validRuntime?0:1,Number(r.release_year),Number(r.release_date.slice(5,7)),lang==='en'?1:0,lang?0:1,genres.length?0:1,...TOP_GENRES.map(g=>genres.includes(g)?1:0)];
}
function fitScaler(rows) {
  if(!rows.length) throw Error('Entrenamiento vacío');
  const rt=rows.map(r=>Number(r.runtime)).filter(x=>x>0&&x<=600).sort((a,b)=>a-b);
  const runtimeMedian=rt.length?(rt[Math.floor((rt.length-1)/2)]+rt[Math.floor(rt.length/2)])/2:0;
  const x=rows.map(r=>vector(r,runtimeMedian));
  const means=FEATURES.map((_,i)=>mean(x.map(r=>r[i])));
  const stds=FEATURES.map((_,i)=>Math.sqrt(mean(x.map(r=>(r[i]-means[i])**2)))||1);
  return {runtimeMedian,means,stds};
}
async function readCohort(file) {
  const groups={train:[],validation:[],test:[],reserve:[]};
  let header, pending=null; const ids=new Set();
  const lines=readline.createInterface({input:fs.createReadStream(file,{encoding:'utf8'}),crlfDelay:Infinity});
  for await(const line of lines){
    const record=pending===null?line:pending+'\n'+line;
    if(record.length>4*1024*1024)throw Error('Registro demasiado largo');
    const fields=parseRecord(record);
    if(fields===null){pending=record;continue;} pending=null;
    if(!header){header=fields;header[0]=header[0].replace(/^\uFEFF/,'');
      if(new Set(header).size!==header.length)throw Error('Encabezados duplicados');
      for(const k of ['id','release_year','release_date','status','budget','revenue','runtime','original_language','genres','alert_count','periodo_propuesto'])if(!header.includes(k))throw Error('Falta columna '+k);
      continue;}
    if(fields.length!==header.length)throw Error('CSV inconsistente');
    const r=Object.fromEntries(header.map((h,i)=>[h,fields[i]]));
    const y=Number(r.release_year),b=Number(r.budget),rev=Number(r.revenue);
    if(!/^\d+$/.test(r.id)||!Number.isSafeInteger(+r.id)||+r.id<=0||ids.has(+r.id)||!Number.isInteger(y)||y<1888||y>2026||!dateValid(r.release_date)||+r.release_date.slice(0,4)!==y||r.release_date>'2026-11-26'||r.status!=='Released'||!Number.isSafeInteger(b)||b<=0||!Number.isSafeInteger(rev)||rev<=0||! /^\d+$/.test(r.alert_count))throw Error('Registro inválido: '+r.id);
    ids.add(+r.id);
    const key=period(y);
    if(r.periodo_propuesto!==({train:'entrenamiento',validation:'validacion',test:'prueba',reserve:'reserva'})[key])throw Error('Periodo inconsistente '+r.id);
    groups[key].push(r);
  }
  if(pending!==null||!header)throw Error('CSV incompleto');
  for(const key of ['train','validation','test'])if(!groups[key].length||new Set(groups[key].map(r=>+r.revenue>+r.budget)).size!==2)throw Error('Partición sin ambas clases: '+key);
  return groups;
}
function classification(rows,probs,threshold=.5){
  if(!rows.length||rows.length!==probs.length)throw Error('Longitudes inválidas');
  let tp=0,tn=0,fp=0,fn=0,brier=0,logLoss=0;
  rows.forEach((r,i)=>{
    const y=Number(+r.revenue>+r.budget),p=probs[i];
    if(!Number.isFinite(p)||p<0||p>1)throw Error('Probabilidad inválida');
    if(y){p>=threshold?tp++:fn++;}else{p>=threshold?fp++:tn++;}
    brier+=(p-y)**2;
    const q=Math.max(1e-6,Math.min(1-1e-6,p));
    logLoss-=y*Math.log(q)+(1-y)*Math.log(1-q);
  });
  const div=(a,b)=>b?a/b:null;
  const recall=div(tp,tp+fn),specificity=div(tn,tn+fp);
  return {n:rows.length,tp,tn,fp,fn,accuracy:(tp+tn)/rows.length,precision:div(tp,tp+fp),recall,specificity,balancedAccuracy:recall===null||specificity===null?null:(recall+specificity)/2,f1:div(2*tp,2*tp+fp+fn),brier:brier/rows.length,logLoss:logLoss/rows.length,threshold};
}
function calibrate(rows,probs){
  // Platt scaling: solo validación, penalización pequeña y pendiente positiva.
  let a=1,b=0;
  const xs=probs.map(logit),ys=rows.map(r=>Number(+r.revenue>+r.budget));
  for(let step=0;step<1000;step++){
    const e=xs.map((x,i)=>sigmoid(a*x+b)-ys[i]);
    a=Math.max(0.001,Math.min(10,a-.03*(mean(e.map((v,i)=>v*xs[i]))+.001*(a-1))));
    b-=.03*(mean(e)+.001*b);
  }
  const calibrated=probs.map(p=>sigmoid(a*logit(p)+b));
  if(classification(rows,calibrated).logLoss>classification(rows,probs).logLoss)return {a:1,b:0};
  return {a,b};
}
const applyCalibration=(p,c)=>sigmoid(c.a*logit(p)+c.b);
function selectThreshold(rows,probs){
  let best={threshold:.5,score:classification(rows,probs,.5).balancedAccuracy};
  for(let i=5;i<=95;i++){
    const threshold=i/100,score=classification(rows,probs,threshold).balancedAccuracy;
    if(score>best.score+1e-12||(Math.abs(score-best.score)<1e-12&&Math.abs(threshold-.5)<Math.abs(best.threshold-.5)))best={threshold,score};
  }
  return best.threshold;
}
function metrics(rows,pred){
  const cls=classification(rows,pred.probs,pred.threshold);
  const actual=rows.map(r=>+r.revenue), avg=mean(actual);
  const logs=pred.logs.map(x=>Math.max(0,x)),money=logs.map(Math.expm1);
  if(money.some(x=>!Number.isFinite(x)))throw Error('Ingresos no finitos');
  const el=logs.map((x,i)=>x-Math.log1p(actual[i])),em=money.map((x,i)=>x-actual[i]);
  const ss=actual.reduce((s,x)=>s+(x-avg)**2,0);
  return {...cls,regression:{maeLog:mean(el.map(Math.abs)),rmseLog:Math.sqrt(mean(el.map(x=>x*x))),mae:mean(em.map(Math.abs)),rmse:Math.sqrt(mean(em.map(x=>x*x))),r2:ss?1-em.reduce((s,x)=>s+x*x,0)/ss:null},disagreements:rows.filter((r,i)=>(money[i]>+r.budget)!==(pred.probs[i]>=pred.threshold)).length};
}
function build(tf,kind,seed){
  let n=seed; const dense=(units,activation,name,l2)=>tf.layers.dense({units,activation,name,kernelInitializer:tf.initializers.glorotUniform({seed:n++}),...(l2?{kernelRegularizer:tf.regularizers.l2({l2})}:{})});
  const input=tf.input({shape:[FEATURES.length]});
  let shared=dense(kind==='reference'?96:64,'relu','shared1',.001).apply(input);
  if(kind==='reference')shared=tf.layers.batchNormalization().apply(shared);
  shared=tf.layers.dropout({rate:kind==='reference'?.25:.15,seed:n++}).apply(shared);
  shared=dense(kind==='reference'?48:32,'relu','shared2',.001).apply(shared);
  shared=tf.layers.dropout({rate:.15,seed:n++}).apply(shared);
  const rev=dense(1,'linear','revenue_out').apply(dense(24,'relu','rev_hidden').apply(shared));
  const cls=dense(1,'sigmoid','profit_out').apply(dense(24,'relu','cls_hidden').apply(shared));
  const model=tf.model({inputs:input,outputs:[rev,cls]});
  // Objetivo logarítmico estandarizado: misma escala para los dos modelos.
  model.compile({optimizer:tf.train.adam(.001),loss:['meanSquaredError','binaryCrossentropy']});
  return model;
}
async function save(tf,model,dir,metadata){
  fs.mkdirSync(dir,{recursive:true});
  await model.save(tf.io.withSaveHandler(async a=>{
    fs.writeFileSync(path.join(dir,'model.json'),JSON.stringify({modelTopology:a.modelTopology,weightsManifest:[{paths:['weights.bin'],weights:a.weightSpecs}]},null,2));
    fs.writeFileSync(path.join(dir,'weights.bin'),Buffer.from(a.weightData));
    return {modelArtifactsInfo:{dateSaved:new Date(),modelTopologyType:'JSON'}};
  }));
  fs.writeFileSync(path.join(dir,'metadata.json'),JSON.stringify(metadata,null,2));
}
async function run(){
  const tf=require('@tensorflow/tfjs');
  await tf.ready();
  const file=path.join(ROOT,'data','generated','financial_candidates.csv');
  const root=path.join(ROOT,'data','generated','experiments');
  const epochs=Number(process.argv[2]||60);
  if(!Number.isInteger(epochs)||epochs<1||epochs>500)throw Error('Épocas: 1 a 500');
  const groups=await readCohort(file);
  const scaler=fitScaler(groups.train);
  const logs=groups.train.map(r=>Math.log1p(+r.revenue));
  const targetMean=mean(logs); const target={mean:targetMean,std:Math.sqrt(mean(logs.map(x=>(x-targetMean)**2)))||1};
  const tensorSet=rows=>[tf.tensor2d(normalizeRows(rows,scaler)),tf.tensor2d(rows.map(r=>[(Math.log1p(+r.revenue)-target.mean)/target.std])),tf.tensor2d(rows.map(r=>[Number(+r.revenue>+r.budget)]))];
  const train=tensorSet(groups.train),val=tensorSet(groups.validation);
  fs.mkdirSync(root,{recursive:true});
  const dest=fs.mkdtempSync(path.join(root,'v2.2-'));
  const results={version:'2.2.0-experimental',features:FEATURES,counts:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.length])),sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),epochs,seed:2026,models:{},baseline:{alwaysPositive:classification(groups.test,groups.test.map(()=>1)),alwaysNegative:classification(groups.test,groups.test.map(()=>0))}};
  try{
    for(const kind of ['reference','candidate']){
      const model=build(tf,kind,2026); const history=[]; let best=Infinity,bestWeights=null,bestEpoch=0,stale=0;
      try{
        await model.fit(train[0],train.slice(1),{epochs,batchSize:64,shuffle:false,validationData:[val[0],val.slice(1)],verbose:0,callbacks:{onEpochEnd:(epoch,l)=>{
          const row={epoch:epoch+1,...l};history.push(row);
          if(!Number.isFinite(l.val_loss))throw Error('Pérdida inválida');
          if(l.val_loss<best-1e-6){if(bestWeights)tf.dispose(bestWeights);bestWeights=model.getWeights().map(w=>w.clone());best=l.val_loss;bestEpoch=epoch+1;stale=0;}else if(++stale>=10)model.stopTraining=true;
          console.log(kind,'epoch',epoch+1,'loss',l.loss,'val_loss',l.val_loss);
        }}});
        if(!bestWeights)throw Error('Sin pesos válidos');model.setWeights(bestWeights);
        const predict=rows=>tf.tidy(()=>{const [r,p]=model.predict(tf.tensor2d(normalizeRows(rows,scaler)));return {logs:Array.from(r.dataSync(),x=>x*target.std+target.mean),probs:Array.from(p.dataSync())};});
        const vp=predict(groups.validation),calibration=calibrate(groups.validation,vp.probs),cp=vp.probs.map(p=>applyCalibration(p,calibration)),threshold=selectThreshold(groups.validation,cp);
        const tp=predict(groups.test),testProbs=tp.probs.map(p=>applyCalibration(p,calibration));
        const full=metrics(groups.test,{logs:tp.logs,probs:testProbs,threshold});
        const cleanIndices=groups.test.map((r,i)=>+r.alert_count===0?i:-1).filter(i=>i>=0);
        const sensitivity=cleanIndices.length?metrics(cleanIndices.map(i=>groups.test[i]),{logs:cleanIndices.map(i=>tp.logs[i]),probs:cleanIndices.map(i=>testProbs[i]),threshold}):null;
        const metadata={features:FEATURES,scaler,target,calibration,threshold,bestEpoch,history,validation:{raw:classification(groups.validation,vp.probs),calibrated:classification(groups.validation,cp,threshold)},test:full,sensitivity};
        await save(tf,model,path.join(dest,kind),metadata);
        results.models[kind]={bestEpoch,threshold,test:full,sensitivity};
      }finally{if(bestWeights)tf.dispose(bestWeights);model.dispose();}
    }
    fs.writeFileSync(path.join(dest,'comparison.json'),JSON.stringify(results,null,2));
    console.log(JSON.stringify(results,null,2));console.log('Experimento:',dest);
  }finally{tf.dispose([...train,...val]);}
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={period,vector,fitScaler,normalizeRows,classification,calibrate,applyCalibration,selectThreshold,metrics,readCohort,FEATURES};
