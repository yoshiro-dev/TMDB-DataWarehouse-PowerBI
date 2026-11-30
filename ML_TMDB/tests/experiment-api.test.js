const test=require('node:test'),assert=require('node:assert/strict');
const {interpret,validId}=require('../experiment-api');
test('identificador de experimento restringido',()=>{assert.ok(validId('v2.2-LvKP6r'));assert.ok(!validId('../v2.2-abc'));assert.ok(!validId('v2.2-../abc'));});
test('discrepancia usa umbral calibrado y presupuesto',()=>{assert.equal(interpret(90,.7,100,.58).disagreement,true);assert.equal(interpret(90,.55,100,.58).disagreement,false);assert.equal(interpret(100,.58,100,.58).disagreement,true);});
test('rechaza predicción no finita',()=>assert.throws(()=>interpret(Infinity,.5,100,.58)));
