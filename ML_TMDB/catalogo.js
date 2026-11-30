'use strict';
const fs=require('node:fs'),path=require('node:path');
const DIR=path.join(__dirname,'data','generated');
let db;
function getDB(){
  const p=path.join(DIR,'catalogo.sqlite');
  if(!fs.existsSync(p))return null;
  if(!db){const {DatabaseSync}=require('node:sqlite');db=new DatabaseSync(p,{readOnly:true});}
  return db;
}
function positive(s,d,min,max){if(s===null||s==='')return d;if(!/^\d+$/.test(s))throw new Error('Número inválido');const n=Number(s);if(!Number.isSafeInteger(n)||n<min||n>max)throw new Error('Número fuera de rango');return n;}
function queryCatalog(p){
  const d=getDB();if(!d)return null;
  const q=(p.get('q')||'').trim();if(q.length>160)throw new Error('Búsqueda demasiado larga');
  const tokens=q.match(/[\p{L}\p{N}]+/gu)||[];if(tokens.length>12)throw new Error('Demasiadas palabras');
  const page=positive(p.get('page'),1,1,100000),limit=positive(p.get('limit'),25,1,50);
  const from=positive(p.get('from'),null,1,9999),to=positive(p.get('to'),null,1,9999);
  if(from!==null&&to!==null&&from>to)throw new Error('Rango de años inválido');
  const filters=[],args=[];
  const useFTS=tokens.length>0;
  if(q&&!useFTS)throw new Error('Escribe letras o números para buscar');
  if(useFTS){filters.push('busqueda MATCH ?');args.push(tokens.map(t=>'"'+t+'"*').join(' AND '));}
  if(from!==null){filters.push('p.release_year>=?');args.push(from);}
  if(to!==null){filters.push('p.release_year<=?');args.push(to);}
  const financial=p.get('financial')||'all';
  if(!['all','both','missing'].includes(financial))throw new Error('Filtro financiero inválido');
  if(financial==='both')filters.push('p.budget IS NOT NULL AND p.revenue IS NOT NULL');
  if(financial==='missing')filters.push('(p.budget IS NULL OR p.revenue IS NULL)');
  const lang=(p.get('lang')||'').trim().toLowerCase();if(lang){if(!/^[a-z]{2,3}$/.test(lang))throw new Error('Código de idioma inválido');filters.push('p.original_language=?');args.push(lang);}
  const sql=`SELECT p.id,p.title,p.original_title,p.release_year,p.status,p.budget,p.revenue,p.runtime,p.original_language,p.genres,p.production_companies,p.production_countries,p.vote_count,p.vote_average,p.popularity FROM ${useFTS?'busqueda JOIN peliculas p ON p.id=busqueda.rowid':'peliculas p'} ${filters.length?'WHERE '+filters.join(' AND '):''} ORDER BY ${useFTS?'busqueda.rank, p.id':'p.id'} LIMIT ? OFFSET ?`;
  const r=d.prepare(sql).all(...args,limit+1,(page-1)*limit);
  return {page,limit,hasMore:r.length>limit,results:r.slice(0,limit)};
}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function handleCatalog(req,res,url){
  if(req.method!=='GET')return false;
  if(url.pathname==='/catalogo'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fs.readFileSync(path.join(__dirname,'public','catalogo.html')));return true;
  }
  if(url.pathname!=='/api/catalogo'&&url.pathname!=='/api/catalogo/resumen')return false;
  try{
    if(url.pathname.endsWith('/resumen')){
      const p=path.join(DIR,'auditoria.json');
      if(!fs.existsSync(p)){json(res,503,{error:'Primero ejecuta npm run extract -- "ruta/TMDB_recuperado.csv"'});return true;}
      json(res,200,JSON.parse(fs.readFileSync(p,'utf8')));return true;
    }
    const r=queryCatalog(url.searchParams);
    if(r===null)json(res,503,{error:'Catálogo aún no generado. Ejecuta npm run extract -- "ruta/TMDB_recuperado.csv"'});else json(res,200,r);
  }catch(e){console.error('Catálogo:',e.message);json(res,400,{error:e.code==='ERR_UNKNOWN_BUILTIN_MODULE'?'El catálogo necesita Node.js 22.13 o superior.':e.message});}
  return true;
}
module.exports={handleCatalog,queryCatalog};
