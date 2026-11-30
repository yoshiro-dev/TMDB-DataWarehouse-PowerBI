'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {hashFile,walk,validExperiment}=require('./verify-portable');
const ROOT=__dirname;
const CODE=['app.js','catalogo.js','dataset.js','evaluate.js','extract.js','train.js','train-v22.js','train-v221.js','experiment-api.js','audit-v221.js','lab-api.js','LAB_V23.md','export-portable.js','verify-portable.js','package.json','package-lock.json','README.md','AUDITORIA.md','EXTRACCION.md','EXPERIMENTO_V22.md','OPTIMIZACION_V221.md','AUDITORIA_V221.md','PORTABILIDAD.md','Iniciar_TMDB.bat','Verificar_Instalacion.bat','public','model','tests','data/peliculas.csv'];
const GENERATED=['catalogo.sqlite','auditoria.json','financial_candidates.csv','financial_sin_alertas.csv','financial_excluidas.csv'];
function isInside(parent,child){const r=path.relative(parent,child);return r===''||(!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r));}
function copy(src,dst){
 const st=fs.lstatSync(src);if(st.isSymbolicLink())throw Error('Enlace no admitido: '+src);
 if(st.isDirectory()){fs.mkdirSync(dst,{recursive:true});for(const f of fs.readdirSync(src))copy(path.join(src,f),path.join(dst,f));}
 else if(st.isFile()){fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(src,dst);}
 else throw Error('Tipo de archivo no admitido: '+src);
}
function main(){
 if(process.platform!=='win32'||process.arch!=='x64')throw Error('Exportador para Windows x64. Usa Node.js x64.');
 const [output,id22,id221]=process.argv.slice(2);
 if(!output||!validExperiment(id22,'22')||!validExperiment(id221,'221'))throw Error('Uso: node export-portable.js "C:\\ruta\\ML_TMDB_Portable" v2.2-IDENTIFICADOR v2.2.1-IDENTIFICADOR');
 const dest=path.resolve(output);
 if(isInside(ROOT,dest)||fs.existsSync(dest))throw Error('El destino debe ser una carpeta nueva fuera del proyecto.');
 const parent=fs.realpathSync(path.dirname(dest));if(isInside(fs.realpathSync(ROOT),parent))throw Error('Destino dentro del proyecto.');
 const data=path.join(ROOT,'data','generated');
 for(const f of ['catalogo.sqlite-wal','catalogo.sqlite-shm','catalogo.sqlite-journal'])if(fs.existsSync(path.join(data,f)))throw Error('SQLite tiene un archivo de transacción. Detén la aplicación y revisa la base.');
 require('node:sqlite');require('@tensorflow/tfjs');
 const items=[...CODE.map(p=>[path.join(ROOT,p),p]),...GENERATED.map(p=>[path.join(data,p),'data/generated/'+p]),[path.join(data,'experiments',id22),'data/generated/experiments/'+id22],[path.join(data,'experiments-v221',id221),'data/generated/experiments-v221/'+id221],[path.join(ROOT,'node_modules'),'node_modules'],[process.execPath,'runtime/node.exe']];
 const license=path.join(path.dirname(process.execPath),'LICENSE');if(fs.existsSync(license))items.push([license,'runtime/LICENSE']);
 for(const [src] of items)if(!fs.existsSync(src))throw Error('Falta: '+src);
 const tmp=fs.mkdtempSync(path.join(parent,'.tmdb-portable-'));
 try{
  for(const [src,rel] of items){console.log('Copiando:',rel);copy(src,path.join(tmp,rel));}
  const files=walk(tmp).map(p=>({path:p,bytes:fs.statSync(path.join(tmp,p)).size,sha256:hashFile(path.join(tmp,p))}));
  const manifest={format:1,version:'2.3.0-portable-preview',created:new Date().toISOString(),node:process.version,arch:process.arch,experiments:{v22:id22,v221:id221},files};
  fs.writeFileSync(path.join(tmp,'manifest.json'),JSON.stringify(manifest,null,2));
  const result=spawnSync(path.join(tmp,'runtime','node.exe'),[path.join(tmp,'verify-portable.js')],{cwd:tmp,stdio:'inherit'});
  if(result.error||result.status!==0)throw Error('La copia no superó la verificación.');
  if(fs.existsSync(dest))throw Error('El destino apareció durante la exportación.');
  fs.renameSync(tmp,dest);console.log('Paquete listo:',dest,'| bytes:',files.reduce((s,f)=>s+f.bytes,0));
 }catch(e){fs.rmSync(tmp,{recursive:true,force:true});throw e;}
}
if(require.main===module){try{main();}catch(e){console.error(e.message);process.exitCode=1;}}
