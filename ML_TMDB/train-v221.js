'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {readCohort,fitScaler,normalizeRows,classification,metrics,FEATURES}=require('./train-v22');
const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
const ratio=r=>Math.log(+r.revenue)-Math.log(+r.budget);
function median(a){if(!a.length)throw Error('Muestra vacía');const s=a.slice().sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2;}
function shuffle(rows,seed){const a=rows.slice();let s=seed>>>0;for(let i=a.length-1;i>0;i--){s=(Math.imul(s,1664525)+1013904223)>>>0;const j=Math.floor(s/4294967296*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function devSplit(groups){return {train:groups.train,stop:groups.validation.filter(r=>+r.release_year===2019),calibration:groups.validation.filter(r=>+r.release_year===2020)};}
function residuals(rows,pred){if(!rows.length||rows.length!==pred.length)throw Error('Calibración inválida');return rows.map((r,i)=>ratio(r)-pred[i]);}
function forecast(logRatio,budget,errors){
 if(!Number.isFinite(logRatio)||!Number.isFinite(budget)||budget<=0||!errors.length||errors.some(x=>!Number.isFinite(x)))throw Error('Pronóstico inválido');
 const centered=logRatio+median(errors);
 const probability=errors.filter(e=>logRatio+e>0).length/errors.length;
 const revenue=Math.exp(Math.log(budget)+centered);
 if(!Number.isFinite(revenue))throw Error('Ingreso no finito');
 return {probability,revenue,logRatioMedian:centered};
}
function score(rows,pred,errors){const out=rows.map((r,i)=>forecast(pred[i],+r.budget,errors));return metrics(rows,{logs:out.map(x=>Math.log1p(x.revenue)),probs:out.map(x=>x.probability),threshold:.5});}
function describe(rows){const positives=rows.filter(r=>+r.revenue>+r.budget).length;const logRatios=rows.map(ratio);return {n:rows.length,positiveRate:positives/rows.length,alerts:rows.filter(r=>+r.alert_count>0).length,medianBudget:median(rows.map(r=>+r.budget)),medianRevenue:median(rows.map(r=>+r.revenue)),medianLogRatio:median(logRatios)};}
async function train(tf,kind,d,scaler,epochs,seed,dir,config={learningRate:.001,batchSize:64,patience:8}){
 const train=shuffle(d.train,seed),targetValues=train.map(ratio),center=avg(targetValues),scale=Math.sqrt(avg(targetValues.map(x=>(x-center)**2)))||1;
 const tensor=rows=>[tf.tensor2d(normalizeRows(rows,scaler)),tf.tensor2d(rows.map(r=>[(ratio(r)-center)/scale]))];
 const tr=tensor(train),va=tensor(d.stop);
 const model=tf.sequential();let n=seed;
 const dense=(units,activation,extra={})=>tf.layers.dense({units,activation,kernelInitializer:tf.initializers.glorotUniform({seed:n++}),...extra});
 if(kind==='linear'){model.add(dense(1,'linear',{inputShape:[FEATURES.length],kernelRegularizer:tf.regularizers.l2({l2:.005})}));}
 else{model.add(dense(32,'relu',{inputShape:[FEATURES.length],kernelRegularizer:tf.regularizers.l2({l2:.002})}));model.add(tf.layers.dropout({rate:.2,seed:n++}));model.add(dense(16,'relu',{kernelRegularizer:tf.regularizers.l2({l2:.002})}));model.add(dense(1,'linear'));}
 model.compile({optimizer:tf.train.adam(config.learningRate),loss:tf.losses.huberLoss});
 let best=Infinity,bestEpoch=0,stale=0,weights=null;const history=[];
 try{
  await model.fit(tr[0],tr[1],{epochs,batchSize:config.batchSize,shuffle:false,validationData:va,verbose:0,callbacks:{onEpochEnd:(i,l)=>{
   if(!Number.isFinite(l.val_loss)||!Number.isFinite(l.loss))throw Error('Pérdida no finita');
   history.push({epoch:i+1,loss:l.loss,val_loss:l.val_loss});
   if(l.val_loss<best-1e-6){if(weights)tf.dispose(weights);weights=model.getWeights().map(w=>w.clone());best=l.val_loss;bestEpoch=i+1;stale=0;}else if(++stale>=config.patience)model.stopTraining=true;
   console.log(kind,'epoch',i+1,'loss',l.loss,'val_loss',l.val_loss);
  }}});
  if(!weights)throw Error('No hay pesos válidos');model.setWeights(weights);
  const predict=rows=>tf.tidy(()=>Array.from(model.predict(tf.tensor2d(normalizeRows(rows,scaler))).dataSync(),x=>x*scale+center));
  const calPred=predict(d.calibration),errors=residuals(d.calibration,calPred);
  const development={stop2019:score(d.stop,predict(d.stop),errors),calibration2020:score(d.calibration,calPred,errors)};
  // Estas métricas usan información de 2020 y no son una prueba externa.
  const meta={kind,features:FEATURES,scaler,target:{center,scale,definition:'ln(revenue/budget)'},residuals:errors,bestEpoch,history,development,seed,config};
  fs.mkdirSync(dir,{recursive:true});
  await model.save(tf.io.withSaveHandler(async a=>{fs.writeFileSync(path.join(dir,'model.json'),JSON.stringify({modelTopology:a.modelTopology,weightsManifest:[{paths:['weights.bin'],weights:a.weightSpecs}]}));fs.writeFileSync(path.join(dir,'weights.bin'),Buffer.from(a.weightData));return {modelArtifactsInfo:{dateSaved:new Date(),modelTopologyType:'JSON'}};}));
  fs.writeFileSync(path.join(dir,'metadata.json'),JSON.stringify(meta,null,2));
  return {bestEpoch,development};
 }finally{if(weights)tf.dispose(weights);tf.dispose([...tr,...va]);model.dispose();}
}
async function main(){
 const tf=require('@tensorflow/tfjs');await tf.ready();
 const epochs=Number(process.argv[2]||60),seed=Number(process.argv[3]||2026);
 if(!Number.isInteger(epochs)||epochs<1||epochs>500||!Number.isSafeInteger(seed)||seed<1||seed>4294967295)throw Error('Uso: node train-v221.js [1-500 épocas] [semilla positiva]');
 const file=path.join(__dirname,'data','generated','financial_candidates.csv'),groups=await readCohort(file),d=devSplit(groups);
 for(const [k,rows] of Object.entries(d))if(!rows.length||new Set(rows.map(r=>+r.revenue>+r.budget)).size!==2)throw Error('Partición sin ambas clases: '+k);
 const config={learningRate:Number(process.argv[4]||.001),batchSize:Number(process.argv[5]||64),patience:Number(process.argv[6]||8)};
 if(!Number.isFinite(config.learningRate)||config.learningRate<.0001||config.learningRate>.01||![16,32,64,128,256].includes(config.batchSize)||!Number.isInteger(config.patience)||config.patience<2||config.patience>30)throw Error('Hiperparámetros inválidos');
 const scaler=fitScaler(d.train),root=path.join(__dirname,'data','generated','experiments-v221');fs.mkdirSync(root,{recursive:true});const dir=fs.mkdtempSync(path.join(root,'v2.2.1-'));
 const constant=median(d.train.map(ratio)),errors=residuals(d.calibration,d.calibration.map(()=>constant));
 const prevalence=avg(d.train.map(r=>Number(+r.revenue>+r.budget)));
 const report={version:'2.2.1-development',seed,epochs,config,sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),partitions:Object.fromEntries(Object.entries(d).map(([k,v])=>[k,describe(v)])),notEvaluated:{previousTest2021to2023:groups.test.length,reserve2024to2026:groups.reserve.length},warning:'2019 y 2020 son datos de desarrollo; 2020 calibra residuos. No es evaluación independiente. No se calcula rendimiento de prueba ni reserva.',baselines:{prevalence:classification(d.calibration,d.calibration.map(()=>prevalence)),constantRatio:score(d.calibration,d.calibration.map(()=>constant),errors)},models:{}};
 for(const kind of ['linear','neural'])report.models[kind]=await train(tf,kind,d,scaler,epochs,seed,path.join(dir,kind),config);
 fs.writeFileSync(path.join(dir,'development.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));console.log('Experimento de desarrollo:',dir);
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={ratio,median,shuffle,devSplit,residuals,forecast,score};
