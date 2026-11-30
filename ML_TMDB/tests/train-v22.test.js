'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {period,vector,fitScaler,classification,calibrate,applyCalibration,selectThreshold,FEATURES}=require('../train-v22');
const row=(revenue,runtime=100)=>({budget:100,revenue,runtime,release_year:2018,release_date:'2018-05-01',original_language:'en',genres:'Drama'});
test('fronteras cronológicas',()=>assert.deepEqual([2018,2019,2020,2021,2023,2024].map(period),['train','validation','validation','test','test','reserve']));
test('sin variables posteriores al estreno ni objetivo',()=>{const r=row(150);assert.deepEqual(vector(r,90),vector({...r,revenue:999,vote_count:100,popularity:9,roi_approx:100},90));assert.equal(vector(r,90).length,FEATURES.length);});
test('imputación y escala ajustadas con entrenamiento',()=>{const s=fitScaler([row(150,80),row(50,120),row(20,0)]);assert.equal(s.runtimeMedian,100);assert.equal(vector(row(20,0),s.runtimeMedian)[1],100);assert.ok(s.stds.every(x=>x>0));});
test('igualdad negativa, matriz y exactitud balanceada',()=>{const m=classification([row(200),row(100),row(50),row(300)],[.9,.7,.1,.2]);assert.deepEqual([m.tp,m.tn,m.fp,m.fn],[1,1,1,1]);assert.equal(m.balancedAccuracy,.5);});
test('calibración no empeora log loss de validación y umbral válido',()=>{const r=[row(200),row(100),row(40),row(300)],p=[.9,.8,.7,.6],c=calibrate(r,p),q=p.map(x=>applyCalibration(x,c));assert.ok(classification(r,q).logLoss<=classification(r,p).logLoss+1e-9);assert.ok(selectThreshold(r,q)>=.05);});
