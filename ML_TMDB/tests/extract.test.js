const {test}=require('node:test');const assert=require('node:assert/strict');const {parseRecord,dateValid}=require('../extract');
test('CSV: comas, comillas duplicadas, UTF8, salto de línea y campo vacío',()=>assert.deepEqual(parseRecord('"Cine, México","Dijo ""hola""","a\nb",'),['Cine, México','Dijo "hola"','a\nb','']));
test('CSV: comillas incompletas y malformadas',()=>{assert.equal(parseRecord('"abc'),null);assert.throws(()=>parseRecord('"abc"xyz'));assert.throws(()=>parseRecord('a"b,c'));});
test('CSV: campos no citados y vacíos',()=>assert.deepEqual(parseRecord('a,,c,'),['a','','c','']));
test('Fecha ISO real',()=>{assert.equal(dateValid('2020-02-29'),true);assert.equal(dateValid('2021-02-29'),false);assert.equal(dateValid('2020-1-1'),false);});
