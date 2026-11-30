'use strict';
const fs=require('node:fs'),path=require('node:path'),tf=require('@tensorflow/tfjs');
const {readCohort,normalizeRows,FEATURES,metrics}=require('./train-v22');
const {median,ratio,forecast}=require('./train-v221');
const DATA=path.join(__dirname,'data','generated'),ROOT=path.join(DATA,'experiments-v221');
const kinds=['linear','neural'], valid221=id=>typeof id==='string'&&/^v2\.2\.1-[A-Za-z0-9_-]+$/.test(id);
const read=(dir,f)=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
function experiments221(){
 if(!fs.existsSync(ROOT))return [];
 return fs.readdirSync(ROOT,{withFileTypes:true}).filter(x=>x.isDirectory()&&valid221(x.name)).map(x=>x.name).filter(id=>['development.json',...kinds.flatMap(k=>['metadata.json','model.json','weights.bin'].map(f=>path.join(k,f)))].every(f=>fs.existsSync(path.join(ROOT,id,f)))).sort();
}
function experimentDir(id){if(!valid221(id)||!experiments221().includes(id))throw Error('Experimento v2.2.1 incompleto o inválido');return path.join(ROOT,id);}
const budgetBand=b=>b<1000?'Menos de 1,000':b<10000?'1,000 a 9,999':b<1000000?'10,000 a 999,999':b<10000000?'1 a menos de 10 M':b<100000000?'10 a menos de 100 M':'100 M o más';
const bands=['Menos de 1,000','1,000 a 9,999','10,000 a 999,999','1 a menos de 10 M','10 a menos de 100 M','100 M o más'];
function summary(rows){
 if(!rows.length)return {n:0,positives:0,alerts:0,positiveRate:null,alertRate:null,medianBudget:null,medianRevenue:null,medianLogRatio:null};
 const positives=rows.filter(r=>+r.revenue>+r.budget).length,alerts=rows.filter(r=>+r.alert_count>0).length;
 return {n:rows.length,positives,alerts,positiveRate:positives/rows.length,alertRate:alerts/rows.length,medianBudget:median(rows.map(r=>+r.budget)),medianRevenue:median(rows.map(r=>+r.revenue)),medianLogRatio:median(rows.map(ratio))};
}
function segment(rows,pred=null){
 const group=(name,indices)=>{
  const subset=indices.map(i=>rows[i]);
  let evaluation=null;
  if(pred&&subset.length){evaluation=metrics(subset,{logs:indices.map(i=>Math.log1p(pred[i].revenue)),probs:indices.map(i=>pred[i].probability),threshold:.5});}
  return {name,...summary(subset),evaluation,smallSample:subset.length<30};
 };
 const indices=rows.map((_,i)=>i);
 return {total:group('Total',indices),budget:bands.map(b=>group(b,indices.filter(i=>budgetBand(+rows[i].budget)===b))),alerts:[group('Sin alertas',indices.filter(i=>+rows[i].alert_count===0)),group('Con alertas',indices.filter(i=>+rows[i].alert_count>0))]};
}
async function infer221(dir,rows){
 const m=read(dir,'metadata.json'),j=read(dir,'model.json'),b=fs.readFileSync(path.join(dir,'weights.bin'));
 if(JSON.stringify(m.features)!==JSON.stringify(FEATURES)||m.target?.definition!=='ln(revenue/budget)'||!Number.isFinite(m.target.center)||!(m.target.scale>0)||!Array.isArray(m.residuals)||!m.residuals.length)throw Error('Metadatos v2.2.1 incompatibles');
 const x=normalizeRows(rows,m.scaler);if(x.some(r=>r.some(v=>!Number.isFinite(v))))throw Error('Normalización inválida');
 const model=await tf.loadLayersModel(tf.io.fromMemory({modelTopology:j.modelTopology,weightSpecs:j.weightsManifest[0].weights,weightData:b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}));
 try{
  const logRatios=tf.tidy(()=>Array.from(model.predict(tf.tensor2d(x)).dataSync(),v=>v*m.target.scale+m.target.center));
  if(logRatios.length!==rows.length)throw Error('Salida incompatible');
  const predictions=rows.map((r,i)=>forecast(logRatios[i],+r.budget,m.residuals));
  return {predictions,metadata:m};
 }finally{model.dispose();}
}
async function compare221(id,row){
 const dir=experimentDir(id),out={};
 for(const k of kinds){
  const {predictions,metadata:m}=await infer221(path.join(dir,k),[row]),p=predictions[0];
  out[k]={...p,threshold:.5,roi:(p.revenue-row.budget)/row.budget,positive:p.probability>=.5,disagreement:(p.revenue>row.budget)!==(p.probability>=.5),development:m.development,bestEpoch:m.bestEpoch,history:m.history};
 }
 return out;
}
async function audit(id){
 const g=await readCohort(path.join(DATA,'financial_candidates.csv'));
 const periods={train:g.train,stop2019:g.validation.filter(r=>+r.release_year===2019),calibration2020:g.validation.filter(r=>+r.release_year===2020)};
 const result={scope:'Desarrollo hasta 2020; no se calculan métricas de prueba ni reserva.',partitions:Object.fromEntries(Object.entries(periods).map(([k,v])=>[k,segment(v)])),notEvaluated:{previousTest:g.test.length,reserve:g.reserve.length},models:{}};
 if(id){
  const dir=experimentDir(id);
  for(const k of kinds){
   result.models[k]={};
   for(const label of ['stop2019','calibration2020']){
    const rows=periods[label];if(!rows.length)continue;
    const {predictions}=await infer221(path.join(dir,k),rows);
    result.models[k][label]=segment(rows,predictions);
   }
  }
 }
 return result;
}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function handleAudit(req,res,url){
 if(req.method!=='GET')return false;
 if(url.pathname==='/auditoria'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fs.readFileSync(path.join(__dirname,'public','auditoria.html')));return true;}
 if(url.pathname!=='/api/auditoria')return false;
 const id=url.searchParams.get('experiment')||null;
 audit(id).then(data=>json(res,200,data)).catch(e=>json(res,400,{error:e.message}));return true;
}
module.exports={experiments221,compare221,handleAudit,summary,segment,budgetBand,valid221};
