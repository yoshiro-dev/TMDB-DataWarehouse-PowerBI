'use strict';
// v2.1 — extracción reproducible. No toca data/peliculas.csv ni model/.
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const crypto = require('node:crypto');
const { once } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { loadAndValidateDataset } = require('./dataset');
const ROOT = __dirname;
const CUT = '2026-11-26';
const REQUIRED = 'id title status release_date revenue runtime budget homepage imdb_id original_language original_title tagline genres production_companies production_countries spoken_languages keywords source_row release_year budget_known revenue_known gross_difference roi_approx review_flag financial_candidate completeness vote_average vote_count popularity adult'.split(' ');
function parseRecord(s) {
  const fields=[]; let i=0;
  while(true){
    if(s[i]==='"'){
      let start=++i, parts=[];
      while(true){
        const j=s.indexOf('"',i); if(j===-1) return null;
        if(s[j+1]==='"'){parts.push(s.slice(start,j),'"'); i=j+2; start=i; continue;}
        parts.push(s.slice(start,j)); i=j+1; break;
      }
      fields.push(parts.join(''));
      if(i<s.length && s[i]!==',') throw new Error('Carácter después de comillas de cierre');
    } else {
      const j=s.indexOf(',',i); const f=s.slice(i,j===-1?s.length:j);
      if(f.includes('"')) throw new Error('Comillas inesperadas');
      fields.push(f); i=j===-1?s.length:j;
    }
    if(i===s.length) return fields;
    i++;
  }
}
async function* records(file,hash){
  const source=fs.createReadStream(file,{highWaterMark:1024*1024});
  source.on('data', b=>hash.update(b));
  const lines=readline.createInterface({input:source,crlfDelay:Infinity});
  let pending=null, n=0;
  for await(const line of lines){
    n++; const s=pending===null?line:pending+'\n'+line;
    if(s.length>4*1024*1024) throw new Error(`Registro excesivo o comillas sin cerrar cerca de línea ${n}`);
    let r; try{r=parseRecord(s)}catch(e){throw new Error(`Línea ${n}: ${e.message}`)}
    if(r===null){pending=s;continue;} pending=null; yield r;
  }
  if(pending!==null)throw new Error('CSV incompleto: comillas abiertas');
}
const int=s=>/^\d+$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null;
const num=s=>s!==''&&Number.isFinite(Number(s))?Number(s):null;
const flag=s=>s==='Y';
function dateValid(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false; const d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;}
function csv(row){return row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')+'\n';}
const FIELDS='id title status release_date release_year budget revenue runtime original_language genres production_companies production_countries spoken_languages homepage tagline vote_count imdb_id source_row financial_candidate review_flag budget_known revenue_known gross_difference roi_approx'.split(' ');
const ALERTS=['budget_bajo','budget_elevado','revenue_bajo','roi_elevado','importes_iguales','duracion_desconocida_o_atipica','sin_imdb','calculo_inconsistente','estreno_reciente'];
async function main(){
  const input=process.argv[2]; if(!input) throw new Error('Uso: node extract.js "ruta/TMDB_recuperado.csv"');
  const file=path.resolve(input); const before=fs.statSync(file); if(!before.isFile())throw new Error('Fuente no es un archivo');
  const dest=path.join(ROOT,'data','generated');
  if(fs.existsSync(dest))throw new Error('data/generated ya existe. Renómbrala o respáldala antes de repetir.');
  const temp=fs.mkdtempSync(path.join(ROOT,'data','.extract-'));
  let db, out, clean, issues; const hash=crypto.createHash('sha256');
  try{
    db=new DatabaseSync(path.join(temp,'catalogo.sqlite'));
    db.exec(`PRAGMA journal_mode=DELETE; PRAGMA synchronous=NORMAL;
      CREATE TABLE peliculas(id INTEGER PRIMARY KEY, title TEXT NOT NULL, original_title TEXT, release_year INTEGER, status TEXT, budget INTEGER, revenue INTEGER, runtime INTEGER, original_language TEXT, genres TEXT, production_companies TEXT, production_countries TEXT, spoken_languages TEXT, keywords TEXT, vote_count INTEGER, vote_average REAL, popularity REAL, adult TEXT);
      BEGIN;`);
    const insert=db.prepare('INSERT INTO peliculas VALUES ('+Array(18).fill('?').join(',')+')');
    out=fs.openSync(path.join(temp,'financial_candidates.csv'),'w'); clean=fs.openSync(path.join(temp,'financial_sin_alertas.csv'),'w'); issues=fs.openSync(path.join(temp,'financial_excluidas.csv'),'w');
    const head=csv([...FIELDS,...ALERTS,'alert_count','periodo_propuesto']); fs.writeSync(out,head);fs.writeSync(clean,head);fs.writeSync(issues,csv(['id','motivos']));
    const old=loadAndValidateDataset(path.join(ROOT,'data','peliculas.csv')).validRows;
    const oldIds=new Set(old.map(r=>r.pelicula_id));
    const report={version:'2.1.0-extraccion',fuente:path.basename(file),bytes:before.size,fecha_corte:CUT,reglas:{elegible:'Presupuesto e ingresos conocidos y positivos, Released, fecha ISO válida coherente con año entre 1888 y corte. Sin mínimo de votos, ingresos o duración. Alertas no equivalen a falsedad.',periodos:'Entrenamiento <=2018, validación 2019–2020, prueba 2021–2023, reserva 2024–2026. Propuesta, no entrenamiento ejecutado.',sin_alertas:'Solo análisis de sensibilidad, no filtro obligatorio de entrenamiento.'},catalogo:0,ambos_importes_conocidos:0,candidatas_etl:0,elegibles:0,sin_alertas:0,con_alertas:0,positivas:0,negativas:0,igual_presupuesto:0,modelo_201_aceptadas:oldIds.size,coinciden_modelo_201:0,nuevas_vs_modelo_201:0,exclusiones:{},alertas:Object.fromEntries(ALERTS.map(a=>[a,0])),periodos:{entrenamiento:0,validacion:0,prueba:0,reserva:0},periodos_clases:{},campos:0};
    let headers,index; const start=Date.now();
    for await(const row of records(file,hash)){
      if(!headers){headers=row;headers[0]=headers[0].replace(/^\uFEFF/,'');if(new Set(headers).size!==headers.length)throw new Error('Encabezados duplicados');index=Object.fromEntries(headers.map((h,i)=>[h,i]));for(const k of REQUIRED)if(!(k in index))throw new Error('Columna faltante: '+k);report.campos=headers.length;continue;}
      if(row.length!==headers.length)throw new Error(`Fila lógica ${report.catalogo+2}: ${row.length} columnas; esperadas ${headers.length}`);
      const g=k=>row[index[k]]; const id=int(g('id'));if(id===null||id<=0)throw new Error('ID inválido');
      const b=flag(g('budget_known'))?int(g('budget')):null, r=flag(g('revenue_known'))?int(g('revenue')):null;
      const run=int(g('runtime')), y=int(g('release_year')), dt=g('release_date');
      insert.run(id,g('title'),g('original_title'),y||null,g('status'),b>0?b:null,r>0?r:null,run>0?run:null,g('original_language'),g('genres'),g('production_companies'),g('production_countries'),g('spoken_languages'),g('keywords'),int(g('vote_count')),num(g('vote_average')),num(g('popularity')),g('adult'));
      report.catalogo++;
      if(flag(g('financial_candidate')))report.candidatas_etl++;
      if(report.catalogo%100000===0){db.exec('COMMIT; BEGIN;');console.log(`Procesadas: ${report.catalogo.toLocaleString('es-MX')} | elegibles: ${report.elegibles}`);}
      if(!(b>0&&r>0))continue;
      report.ambos_importes_conocidos++;
      const reasons=[];
      if(g('status')!=='Released')reasons.push('estado_no_released');
      if(!dateValid(dt)||y!==Number(dt.slice(0,4))||y<1888||dt>CUT)reasons.push('fecha_no_historica_o_inconsistente');
      if(reasons.length){for(const k of reasons)report.exclusiones[k]=(report.exclusiones[k]||0)+1;fs.writeSync(issues,csv([id,reasons.join(';')]));continue;}
      const roi=(r-b)/b, rawROI=num(g('roi_approx')), diff=num(g('gross_difference'));
      const a=[b<1000,b>=300000000,r<=100,roi>=100,r===b,!(run>0&&run<=600),!g('imdb_id'),diff!==r-b||rawROI===null||Math.abs(rawROI-roi)>1e-8,y>=2024];
      const n=a.filter(Boolean).length;const periodo=y<=2018?'entrenamiento':y<=2020?'validacion':y<=2023?'prueba':'reserva';
      const line=csv([...FIELDS.map(g),...a.map(Number),n,periodo]);fs.writeSync(out,line);if(!n)fs.writeSync(clean,line);
      report.elegibles++;report[n?'con_alertas':'sin_alertas']++;report[r>b?'positivas':'negativas']++;if(r===b)report.igual_presupuesto++;
      if(oldIds.has(id))report.coinciden_modelo_201++;else report.nuevas_vs_modelo_201++;
      report.periodos[periodo]++; const p=report.periodos_clases[periodo]??={positivas:0,negativas:0};p[r>b?'positivas':'negativas']++;
      a.forEach((v,i)=>{if(v)report.alertas[ALERTS[i]]++;});
    }
    if(!headers||!report.catalogo||!report.elegibles)throw new Error('No hay registros suficientes');
    db.exec('COMMIT; CREATE INDEX idx_year ON peliculas(release_year);');
    console.log('Creando índice de búsqueda del catálogo...');
    db.exec(`CREATE VIRTUAL TABLE busqueda USING fts5(title, original_title, genres, production_companies, production_countries, keywords, content='peliculas',content_rowid='id', tokenize='unicode61 remove_diacritics 2'); INSERT INTO busqueda(busqueda) VALUES ('rebuild');`);
    const count=db.prepare('SELECT count(*) n FROM peliculas').get().n;if(count!==report.catalogo)throw new Error('Conteo SQLite inconsistente');
    const after=fs.statSync(file);if(after.size!==before.size||after.mtimeMs!==before.mtimeMs)throw new Error('Fuente cambió durante la extracción');
    report.sha256=hash.digest('hex');report.modelo_201_no_coinciden=oldIds.size-report.coinciden_modelo_201;report.segundos=+( (Date.now()-start)/1000 ).toFixed(2);
    db.close();db=null;fs.closeSync(out);out=null;fs.closeSync(clean);clean=null;fs.closeSync(issues);issues=null;
    fs.writeFileSync(path.join(temp,'auditoria.json'),JSON.stringify(report,null,2));fs.renameSync(temp,dest);
    console.log(JSON.stringify(report,null,2));console.log('Listo:',dest);
  } catch(e){if(db)try{db.close()}catch{};for(const f of [out,clean,issues])if(f!==null&&f!==undefined)try{fs.closeSync(f)}catch{};fs.rmSync(temp,{recursive:true,force:true});throw e;}
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={parseRecord,dateValid};
