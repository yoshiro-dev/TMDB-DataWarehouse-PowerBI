'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const pages=['index.html','comparar.html','auditoria.html','catalogo.html','lab.html'];
const read=f=>fs.readFileSync(path.join(__dirname,'..','public',f),'utf8');
function scripts(html){return [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)].map(m=>m[1]);}
for(const file of pages)test('HTML y JavaScript íntegros: '+file,()=>{
 const html=read(file),code=scripts(html);
 assert.equal((html.match(/<script\b/gi)||[]).length,code.length);
 assert.equal((html.match(/<\/script\s*>/gi)||[]).length,code.length);
 assert.match(html,/<\/html>\s*$/i);assert.equal((html.match(/<\/html>/gi)||[]).length,1);
 assert.ok(code.length>0);for(const js of code)new vm.Script(js,{filename:file});
});
test('comparador carga experimentos y géneros y presenta cinco predicciones',async()=>{
 class El{
  constructor(tag='div'){this.tag=tag;this.children=[];this.value='';this.checked=false;this.disabled=false;this.textContent='';}
  append(...nodes){this.children.push(...nodes);if(this.tag==='select'&&!this.value&&nodes[0]?.value)this.value=nodes[0].value;}
  replaceChildren(){this.children=[];}
  get options(){return this.children;}
  set selectedIndex(i){this.value=this.children[i]?.value||'';}
  querySelectorAll(){return this.children.flatMap(x=>x.children||[]).filter(x=>x.tag==='input'&&x.checked);}
  addEventListener(name,fn){this[name]=fn;}
  setAttribute(){}
 }
 const ids={};for(const id of ['experiment','experiment221','genres','submit','status','form','results','budget','runtime','year','month','companies','lang','homepage','tagline'])ids[id]=new El(['experiment','experiment221'].includes(id)?'select':'div');
 const opt=new El('option');opt.value='';ids.experiment221.append(opt);
 Object.assign(ids.budget,{value:'25000000'});ids.runtime.value='115';ids.year.value='2026';ids.month.value='6';ids.companies.value='3';ids.lang.value='en';
 const result={probability:.6,revenue:40000000,roi:.6,positive:true,threshold:.5,disagreement:false,bestEpoch:1,history:[{loss:.5,val_loss:.4}],test:{accuracy:.6,balancedAccuracy:.6,recall:.6,specificity:.6,f1:.6,tp:3,tn:3,fp:2,fn:2,regression:{mae:100,r2:.2}}};
 const newer={...result,development:{calibration2020:result.test}};
 const responses={'/api/experimentos':{experiments:['v2.2-example'],experiments221:['v2.2.1-example'],genres:['Action','Science Fiction']},'/api/predecir':{prediccion:{probabilidad_rentabilidad_porcentaje:60,revenue_estimado_usd:40000000}},'/api/comparar':{models:{reference:result,candidate:result},models221:{linear:newer,neural:newer}}};
 const document={getElementById:id=>ids[id],createElement:tag=>new El(tag),createTextNode:t=>t,createElementNS:(_,tag)=>new El(tag)};
 const fetch=async url=>({ok:true,json:async()=>responses[url]});
 vm.runInNewContext(scripts(read('comparar.html'))[0],{document,fetch});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(ids.experiment.value,'v2.2-example');assert.equal(ids.experiment221.value,'v2.2.1-example');assert.equal(ids.genres.querySelectorAll().length,2);assert.equal(ids.submit.disabled,false);
 await ids.form.submit({preventDefault(){}});
 assert.equal(ids.results.children.length,5);assert.match(ids.status.textContent,/Inferencia completada/);
});
