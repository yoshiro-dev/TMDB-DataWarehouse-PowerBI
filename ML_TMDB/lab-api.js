'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const {validExperiment}=require('./verify-portable');
const {experiments221,compare221}=require('./audit-v221');
const {readCohort}=require('./train-v22');
const ROOT=__dirname,DATA=path.join(ROOT,'data','generated');
const read=(...p)=>JSON.parse(fs.readFileSync(path.join(...p),'utf8'));
const portable=()=>fs.existsSync(path.join(ROOT,'manifest.json'));
function list22(){
 const d=path.join(DATA,'experiments');if(!fs.existsSync(d))return [];
 return fs.readdirSync(d,{withFileTypes:true}).filter(x=>x.isDirectory()&&validExperiment(x.name,'22')).map(x=>x.name).filter(id=>['comparison.json',...['reference','candidate'].flatMap(k=>['model.json','metadata.json','weights.bin'].map(f=>k+'/'+f))].every(f=>fs.existsSync(path.join(d,id,f)))).sort();
}
function modelCard(id,name,dir,scope){
 const m=read(dir,scope==='legacy'?'norm_params.json':'metadata.json');
 const j=read(dir,'model.json');
 const cfg=j.modelTopology?.config;
 const layers=(Array.isArray(cfg)?cfg:cfg?.layers||[]).map(l=>({name:l.config?.name||l.class_name,type:l.class_name,units:l.config?.units??null,activation:l.config?.activation??null,rate:l.config?.rate??null}));
 const parameters=(j.weightsManifest||[]).flatMap(w=>w.weights||[]).reduce((n,w)=>n+(w.shape||[]).reduce((a,b)=>a*b,1),0);
 const metrics=scope==='legacy'?m.metricas_test:scope==='test'?m.test:m.development;
 return {id,name,scope,layers,parameters,features:m.features||m.arquitectura?.features||[],history:m.history||[],bestEpoch:m.bestEpoch??null,metrics,config:m.config||null};
}
function dashboard(id22,id221){
 const options={v22:list22(),v221:experiments221()};
 if(id22&&!options.v22.includes(id22)||id221&&!options.v221.includes(id221))throw Error('Experimento no disponible');
 id22=id22||options.v22.at(-1);id221=id221||options.v221.at(-1);
 const models=[modelCard('original','v2.0.1 · Original',path.join(ROOT,'model'),'legacy')];
 if(id22)for(const k of ['reference','candidate'])models.push(modelCard(k,'v2.2.0 · '+(k==='reference'?'Referencia':'Candidato'),path.join(DATA,'experiments',id22,k),'test'));
 if(id221)for(const k of ['linear','neural'])models.push(modelCard(k,'v2.2.1 · '+(k==='linear'?'Lineal':'Neuronal'),path.join(DATA,'experiments-v221',id221,k),'development'));
 const audit=fs.existsSync(path.join(DATA,'auditoria.json'))?read(DATA,'auditoria.json'):null;
 return {version:'2.3.0-preview',portable:portable(),options,selected:{v22:id22,v221:id221},catalog:audit?{total:audit.catalogo,financial:audit.elegibles,periods:audit.periodos}:null,models,system:{node:process.version,platform:process.platform,arch:process.arch,logicalCPUs:os.cpus().length,ramBytes:os.totalmem(),processRss:process.memoryUsage().rss}};
}
function trainingConfig(p){
 if(!p||typeof p!=='object')throw Error('Configuración inválida');
 const {epochs,seed,learningRate,batchSize,patience}=p;
 if(!Number.isInteger(epochs)||epochs<1||epochs>200||!Number.isSafeInteger(seed)||seed<1||seed>4294967295||!Number.isFinite(learningRate)||learningRate<.0001||learningRate>.01||![16,32,64,128,256].includes(batchSize)||!Number.isInteger(patience)||patience<2||patience>30)throw Error('Hiperparámetros fuera de rango');
 return {epochs,seed,learningRate,batchSize,patience};
}
let job=null;
function startTraining(p){
 if(portable())throw Error('Entrenamiento deshabilitado en el paquete portable para conservar su integridad');
 if(job?.status==='running')throw Error('Ya existe un entrenamiento activo');
 const c=trainingConfig(p);if(!fs.existsSync(path.join(DATA,'financial_candidates.csv')))throw Error('Falta el CSV financiero generado');
 const child=spawn(process.execPath,[path.join(ROOT,'train-v221.js'),...Object.values(c).map(String)],{cwd:ROOT,stdio:['ignore','pipe','pipe'],windowsHide:true});
 const current=job={status:'running',config:c,started:new Date().toISOString(),lines:[],progress:null,exitCode:null};
 let pending='';
 const line=s=>{current.lines.push(s.slice(0,500));if(current.lines.length>100)current.lines.shift();const m=s.match(/^(linear|neural) epoch (\d+) loss ([\d.eE+-]+) val_loss ([\d.eE+-]+)$/);if(m)current.progress={model:m[1],epoch:+m[2],loss:+m[3],valLoss:+m[4]};};
 child.stdout.setEncoding('utf8');child.stdout.on('data',s=>{pending+=s;const parts=pending.split(/\r?\n/);pending=parts.pop();parts.forEach(line);if(pending.length>100000)pending=pending.slice(-1000);});
 child.stderr.setEncoding('utf8');child.stderr.on('data',s=>s.split(/\r?\n/).filter(Boolean).forEach(line));
 child.on('error',e=>{line(e.message);current.status='failed';});
 child.on('close',code=>{if(pending)line(pending);current.exitCode=code;current.status=code===0?'completed':'failed';current.finished=new Date().toISOString();});
 return current;
}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function sameOrigin(req){const o=req.headers.origin;return !o||o==='http://localhost:3000'||o==='http://127.0.0.1:3000';}
function post(req,res,fn){
 if(!sameOrigin(req)||!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')){json(res,403,{error:'Petición local JSON requerida'});return;}
 let s='',size=0;req.setEncoding('utf8');req.on('data',c=>{size+=Buffer.byteLength(c);if(size<=16384)s+=c;});
 req.on('end',async()=>{if(size>16384)return json(res,413,{error:'Petición demasiado grande'});try{json(res,200,await fn(JSON.parse(s)));}catch(e){json(res,400,{error:e.message});}});
}
function matchesHistory(rows,q){const key=q.trim().toLowerCase();return rows.filter(r=>String(r.id)===key||String(r.title||'').toLowerCase().includes(key)).slice(0,25);}
async function historical(q,id){
 if(typeof q!=='string'||q.trim().length<2||q.length>120)throw Error('Busca por título o ID (2 a 120 caracteres)');
 if(!experiments221().includes(id))throw Error('Selecciona un experimento v2.2.1');
 const groups=await readCohort(path.join(DATA,'financial_candidates.csv'));
 // 2021–2023 ya se inspeccionó en v2.2.0: demostración, no prueba independiente.
 const rows=matchesHistory(groups.test,q);
 return rows.map(r=>({id:r.id,title:r.title,budget:+r.budget,revenue:+r.revenue,year:+r.release_year}));
}
async function historicalPredict(p){
 if(!p||!experiments221().includes(p.experiment)||typeof p.id!=='string'||!/^\d+$/.test(p.id))throw Error('Selección inválida');
 const groups=await readCohort(path.join(DATA,'financial_candidates.csv')),r=groups.test.find(x=>x.id===p.id);if(!r)throw Error('Película fuera del periodo 2021–2023');
 const t=performance.now(),models=await compare221(p.experiment,{...r,budget:+r.budget}),elapsedMs=performance.now()-t;
 return {id:r.id,title:r.title,year:+r.release_year,budget:+r.budget,revenue:+r.revenue,models,elapsedMs,scope:'Demostración retrospectiva 2021–2023, no evaluación independiente'};
}
function handleLab(req,res,url){
 if(req.method==='GET'&&url.pathname==='/lab'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fs.readFileSync(path.join(ROOT,'public','lab.html')));return true;}
 if(req.method==='GET'&&url.pathname==='/api/lab'){try{json(res,200,dashboard(url.searchParams.get('v22'),url.searchParams.get('v221')));}catch(e){json(res,400,{error:e.message});}return true;}
 if(req.method==='GET'&&url.pathname==='/api/lab/job'){json(res,200,{job});return true;}
 if(req.method==='POST'&&url.pathname==='/api/lab/train'){post(req,res,startTraining);return true;}
 if(req.method==='GET'&&url.pathname==='/api/lab/history'){historical(url.searchParams.get('q'),url.searchParams.get('experiment')).then(r=>json(res,200,{results:r})).catch(e=>json(res,400,{error:e.message}));return true;}
 if(req.method==='POST'&&url.pathname==='/api/lab/history'){post(req,res,historicalPredict);return true;}
 return false;
}
module.exports={handleLab,trainingConfig,matchesHistory,sameOrigin};
