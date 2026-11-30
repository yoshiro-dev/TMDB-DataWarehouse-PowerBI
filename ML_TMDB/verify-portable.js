'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net');
const {spawn}=require('node:child_process');
const ROOT=__dirname;
function hashFile(file){const h=crypto.createHash('sha256'),fd=fs.openSync(file,'r'),b=Buffer.allocUnsafe(1024*1024);try{let n;while((n=fs.readSync(fd,b,0,b.length,null))>0)h.update(b.subarray(0,n));return h.digest('hex');}finally{fs.closeSync(fd);}}
function walk(dir,root=dir){const result=[];for(const name of fs.readdirSync(dir).sort()){const p=path.join(dir,name),st=fs.lstatSync(p);if(st.isSymbolicLink())throw Error('Enlace no admitido: '+p);if(st.isDirectory())result.push(...walk(p,root));else if(st.isFile())result.push(path.relative(root,p).split(path.sep).join('/'));else throw Error('Tipo no admitido: '+p);}return result;}
const validExperiment=(id,kind)=>typeof id==='string'&&(kind==='22'?/^v2\.2-[A-Za-z0-9_-]+$/:/^v2\.2\.1-[A-Za-z0-9_-]+$/).test(id);
function safeRelative(p){return typeof p==='string'&&p.length>0&&!p.includes('\\')&&!p.includes(':')&&!p.includes('\0')&&p.split('/').every(s=>s&&s!=='.'&&s!=='..'&&!s.endsWith('.')&&!s.endsWith(' '));}
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
function verify(root=ROOT){
 const m=read(path.join(root,'manifest.json'));
 if(m.format!==1||m.arch!=='x64'||!validExperiment(m.experiments?.v22,'22')||!validExperiment(m.experiments?.v221,'221')||!Array.isArray(m.files)||!m.files.length)throw Error('Manifiesto inválido');
 const actual=walk(root).filter(p=>p!=='manifest.json'),expected=new Set();
 for(const f of m.files){
  if(!safeRelative(f.path)||expected.has(f.path.toLowerCase())||!Number.isSafeInteger(f.bytes)||f.bytes<0||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('Entrada de manifiesto inválida');
  expected.add(f.path.toLowerCase());
 }
 if(actual.length!==expected.size||actual.some(p=>!expected.has(p.toLowerCase())))throw Error('Archivos faltantes o adicionales.');
 for(const f of m.files){const p=path.join(root,...f.path.split('/'));if(fs.statSync(p).size!==f.bytes||hashFile(p)!==f.sha256)throw Error('Integridad incorrecta: '+f.path);}
 const data=path.join(root,'data','generated'),audit=read(path.join(data,'auditoria.json')),cohortHash=hashFile(path.join(data,'financial_candidates.csv'));
 const r22=read(path.join(data,'experiments',m.experiments.v22,'comparison.json')),r221=read(path.join(data,'experiments-v221',m.experiments.v221,'development.json'));
 if(r22.sourceSha256!==cohortHash||r221.sourceSha256!==cohortHash)throw Error('Los experimentos no corresponden al CSV incluido.');
 if(r22.counts.train+r22.counts.validation+r22.counts.test+r22.counts.reserve!==audit.elegibles)throw Error('Conteos financieros inconsistentes.');
 const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(path.join(data,'catalogo.sqlite'),{readOnly:true});
 try{if(db.prepare('SELECT count(*) n FROM peliculas').get().n!==audit.catalogo)throw Error('Conteo de catálogo incorrecto');db.prepare("SELECT rowid FROM busqueda WHERE busqueda MATCH 'action*' LIMIT 1").all();}finally{db.close();}
 console.log('Integridad OK:',m.files.length,'archivos | catálogo:',audit.catalogo,'| financieras:',audit.elegibles,'| Node:',process.version);
 return m;
}
async function smoke(m){
 // Evita conectarse accidentalmente a otra instancia que esté usando el puerto.
 await new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',()=>reject(Error('Puerto 3000 ocupado; detén la aplicación antes de verificar.')));s.listen(3000,'127.0.0.1',()=>s.close(resolve));});
 const env={...process.env};delete env.NODE_PATH;delete env.NODE_OPTIONS;
 const child=spawn(process.execPath,[path.join(ROOT,'app.js')],{cwd:ROOT,stdio:['ignore','pipe','pipe'],env});
 let output='',error=null;child.on('error',e=>{error=e;});for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{output=(output+b.toString()).slice(-12000);});
 const request=async(url,payload)=>{const r=await fetch('http://127.0.0.1:3000'+url,{...(payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error(url+' HTTP '+r.status);return r.json();};
 try{
  let ready=false;for(let i=0;i<100;i++){if(error||child.exitCode!==null)throw Error('Servidor no inició: '+output);if(output.includes('activo en http://localhost:3000')){ready=true;break;}await new Promise(r=>setTimeout(r,200));}
  if(!ready)throw Error('Servidor no disponible: '+output);
  const p={experiment:m.experiments.v22,experiment221:m.experiments.v221,budget:25000000,runtime:115,release_year:2023,release_month:6,num_companies:3,is_english:true,has_homepage:true,has_tagline:true,genres:['Action','Science Fiction']};
  const old=await request('/api/predecir',p),r=await request('/api/comparar',p);
  if(!Number.isFinite(old.prediccion?.revenue_estimado_usd)||[r.models?.reference,r.models?.candidate,r.models221?.linear,r.models221?.neural].some(x=>!Number.isFinite(x?.revenue)||!Number.isFinite(x?.probability)))throw Error('Predicciones incompletas');
  const c=await request('/api/catalogo?q=action&limit=1'),a=await request('/api/auditoria?experiment='+encodeURIComponent(m.experiments.v221));
  if(!Array.isArray(c.results)||!a.models?.neural?.calibration2020||!a.models?.linear?.stop2019)throw Error('Catálogo o auditoría incompletos');
  const lab=await request('/api/lab?v22='+encodeURIComponent(m.experiments.v22)+'&v221='+encodeURIComponent(m.experiments.v221));if(lab.models.length!==5||!lab.portable)throw Error('Laboratorio portable incompleto');
  for(const route of ['/','/comparar','/catalogo','/auditoria','/lab']){const r=await fetch('http://127.0.0.1:3000'+route,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error(route+' HTTP '+r.status);await r.text();}
  console.log('Prueba funcional OK: cinco modelos, catálogo, auditoría y páginas.');
 }finally{child.kill();}
}
async function main(){if(process.platform!=='win32'||process.arch!=='x64')throw Error('Se requiere Windows x64.');const m=verify();if(process.argv.includes('--smoke'))await smoke(m);}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={hashFile,walk,validExperiment,safeRelative};
