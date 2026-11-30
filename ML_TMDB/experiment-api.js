'use strict';
const fs=require('node:fs'),path=require('node:path'),tf=require('@tensorflow/tfjs');
const {FEATURES,vector,applyCalibration}=require('./train-v22');
const {TOP_GENRES}=require('./dataset');
const {experiments221,compare221}=require('./audit-v221');
const ROOT=path.join(__dirname,'data','generated','experiments');
const kinds=['reference','candidate'];
const read=(dir,file)=>JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
const validId=id=>typeof id==='string'&&/^v2\.2-[A-Za-z0-9_-]+$/.test(id);
function experiments(){
 if(!fs.existsSync(ROOT))return [];
 return fs.readdirSync(ROOT,{withFileTypes:true}).filter(x=>x.isDirectory()&&validId(x.name)).map(x=>x.name).filter(id=>['comparison.json',...kinds.flatMap(k=>['metadata.json','model.json','weights.bin'].map(f=>path.join(k,f)))].every(f=>fs.existsSync(path.join(ROOT,id,f)))).sort();
}
function validate(p){
 if(!p||typeof p!=='object'||!validId(p.experiment)||!experiments().includes(p.experiment))throw Error('Selecciona un experimento completo.');
 const {budget,runtime,release_year,release_month,genres,is_english}=p;
 if(!Number.isFinite(budget)||budget<10000||budget>500000000||!Number.isFinite(runtime)||runtime<40||runtime>300||!Number.isInteger(release_year)||release_year<1914||release_year>2035||!Number.isInteger(release_month)||release_month<1||release_month>12||typeof is_english!=='boolean'||!Array.isArray(genres)||genres.length<1||genres.length>5||new Set(genres).size!==genres.length||genres.some(g=>!TOP_GENRES.includes(g)))throw Error('Características inválidas.');
 return {budget,runtime,release_year,release_date:String(release_year)+'-'+String(release_month).padStart(2,'0')+'-01',original_language:is_english?'en':'other',genres:genres.join(',')};
}
function interpret(revenue,probability,budget,threshold){
 if(!Number.isFinite(revenue)||!Number.isFinite(probability)||probability<0||probability>1||!Number.isFinite(threshold)||threshold<0||threshold>1)throw Error('Predicción o umbral no válido.');
 return {revenue,probability,threshold,roi:(revenue-budget)/budget,positive:probability>=threshold,disagreement:(revenue>budget)!==(probability>=threshold)};
}
async function predict(dir,row){
 const m=read(dir,'metadata.json'),j=read(dir,'model.json'),b=fs.readFileSync(path.join(dir,'weights.bin'));
 if(JSON.stringify(m.features)!==JSON.stringify(FEATURES)||!m.scaler||!m.target||!m.calibration)throw Error('Metadatos incompatibles.');
 const x=vector(row,m.scaler.runtimeMedian).map((v,i)=>(v-m.scaler.means[i])/m.scaler.stds[i]);
 if(x.some(v=>!Number.isFinite(v)))throw Error('Normalización inválida.');
 const model=await tf.loadLayersModel(tf.io.fromMemory({modelTopology:j.modelTopology,weightSpecs:j.weightsManifest[0].weights,weightData:b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}));
 try{
  const [log,p]=tf.tidy(()=>{const [r,c]=model.predict(tf.tensor2d([x]));return [r.dataSync()[0],c.dataSync()[0]];});
  return {...interpret(Math.expm1(Math.max(0,log*m.target.std+m.target.mean)),applyCalibration(p,m.calibration),row.budget,m.threshold),test:m.test,bestEpoch:m.bestEpoch,history:m.history};
 }finally{model.dispose();}
}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function handleExperiment(req,res,url){
 if(req.method==='GET'&&url.pathname==='/comparar'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fs.readFileSync(path.join(__dirname,'public','comparar.html')));return true;
 }
 if(req.method==='GET'&&url.pathname==='/api/experimentos'){try{json(res,200,{experiments:experiments(),experiments221:experiments221(),genres:TOP_GENRES});}catch(e){json(res,500,{error:e.message});}return true;}
 if(req.method!=='POST'||url.pathname!=='/api/comparar')return false;
 let body='',size=0;req.setEncoding('utf8');req.on('data',c=>{size+=Buffer.byteLength(c);if(size<=65536)body+=c;});
 req.on('end',async()=>{
  if(size>65536)return json(res,413,{error:'Petición demasiado grande.'});
  let p,row;try{p=JSON.parse(body);row=validate(p);if(p.experiment221&&!experiments221().includes(p.experiment221))throw Error('Experimento v2.2.1 inválido');}catch(e){return json(res,400,{error:e.message});}
  try{const dir=path.join(ROOT,p.experiment),models={};for(const k of kinds)models[k]=await predict(path.join(dir,k),row);const models221=p.experiment221?await compare221(p.experiment221,row):{};json(res,200,{experiment:p.experiment,models,models221,extrapolation:row.release_year>2023});}catch(e){console.error('Comparador:',e.message);json(res,500,{error:'No se pudieron cargar los modelos experimentales: '+e.message});}
 });return true;
}
module.exports={handleExperiment,interpret,validId};
