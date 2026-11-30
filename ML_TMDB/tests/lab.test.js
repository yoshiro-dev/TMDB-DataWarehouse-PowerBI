const test=require('node:test'),assert=require('node:assert/strict');
const {trainingConfig,matchesHistory,sameOrigin}=require('../lab-api');
const config={epochs:60,seed:2026,learningRate:.001,batchSize:64,patience:8};
test('configuración de laboratorio validada y ordenada',()=>{assert.deepEqual(trainingConfig(config),config);for(const p of [{epochs:0},{epochs:201},{seed:-1},{learningRate:.1},{batchSize:7},{patience:31}])assert.throws(()=>trainingConfig({...config,...p}));});
test('búsqueda histórica por título o ID sin alterar registros',()=>{const a=[{id:'123',title:'Example Film'},{id:'321',title:'Other'}];assert.deepEqual(matchesHistory(a,'example'),[a[0]]);assert.deepEqual(matchesHistory(a,'321'),[a[1]]);assert.equal(matchesHistory(Array(40).fill(a[0]),'example').length,25);});
test('origen local permitido, origen externo rechazado',()=>{assert.ok(sameOrigin({headers:{origin:'http://localhost:3000'}}));assert.ok(!sameOrigin({headers:{origin:'https://example.com'}}));});
