const test=require('node:test'),assert=require('node:assert/strict');
const {ratio,median,shuffle,devSplit,residuals,forecast}=require('../train-v221');
test('razón logarítmica conserva signo e igualdad',()=>{assert.ok(ratio({budget:100,revenue:200})>0);assert.equal(ratio({budget:100,revenue:100}),0);assert.ok(ratio({budget:100,revenue:50})<0);});
test('barajado reproducible sin mutar datos',()=>{const a=Array.from({length:30},(_,i)=>i);const b=shuffle(a,2026);assert.deepEqual(b,shuffle(a,2026));assert.notDeepEqual(b,a);assert.deepEqual(b.slice().sort((x,y)=>x-y),a);});
test('particiones de desarrollo no contienen prueba ni reserva',()=>{const a={release_year:2018},b={release_year:2019},c={release_year:2020};assert.deepEqual(devSplit({train:[a],validation:[b,c],test:[{release_year:2021}],reserve:[{release_year:2024}]}),{train:[a],stop:[b],calibration:[c]});});
test('pronóstico usa la misma distribución para probabilidad e ingreso mediano',()=>{const a=forecast(Math.log(2),100,[-.2,0,.2]);assert.equal(a.probability,1);assert.ok(Math.abs(a.revenue-200)<1e-9);const b=forecast(0,100,[-1,0,1]);assert.equal(b.probability,1/3);assert.ok(Math.abs(b.revenue-100)<1e-9);});
test('residuos y mediana, rechazo de entradas inválidas',()=>{assert.equal(median([3,1,2,4]),2.5);assert.deepEqual(residuals([{budget:100,revenue:100}],[0]),[0]);assert.throws(()=>forecast(0,0,[0]));});
