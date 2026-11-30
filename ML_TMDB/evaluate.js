// Reproduce la prueba aleatoria original con los pesos guardados, sin reentrenar.
const fs = require('node:fs');
const path = require('node:path');
const tf = require('@tensorflow/tfjs');
const { loadAndValidateDataset, extractFeatureVector } = require('./dataset');
const base = __dirname;
const readJSON = name => JSON.parse(fs.readFileSync(path.join(base, 'model', name), 'utf8'));
async function main() {
  const rows = loadAndValidateDataset(path.join(base, 'data', 'peliculas.csv')).validRows.slice();
  const metadata = readJSON('norm_params.json');
  if (rows.length !== metadata.dataset.total_validos) throw new Error('El CSV no coincide con el tamaño del entrenamiento original.');
  let seed = 2026;
  for (let i = rows.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    const j = Math.floor(seed / 4294967296 * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  const test = rows.slice(Math.floor(rows.length * 0.8));
  const m = readJSON('model.json');
  const b = fs.readFileSync(path.join(base, 'model', 'weights.bin'));
  const model = await tf.loadLayersModel(tf.io.fromMemory({
    modelTopology: m.modelTopology,
    weightSpecs: m.weightsManifest[0].weights,
    weightData: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
  }));
  const {means, stds} = metadata.normalizacion;
  const input = tf.tensor2d(test.map(r => extractFeatureVector(r).map((v, i) => (v - means[i]) / stds[i])));
  const [rev, prob] = model.predict(input);
  const y = rev.dataSync(), p = prob.dataSync();
  let tp=0, tn=0, fp=0, fn=0, sqLog=0, absLog=0, sqMoney=0, absMoney=0, sst=0;
  const avg = test.reduce((sum,r)=>sum+r.revenue,0)/test.length;
  test.forEach((r,i)=>{
    if (!Number.isFinite(y[i]) || !Number.isFinite(p[i])) throw new Error('Predicción no finita.');
    if(r.profitable){p[i]>=.5?tp++:fn++;} else {p[i]>=.5?fp++:tn++;}
    const e=y[i]-Math.log1p(r.revenue);
    sqLog+=e*e;absLog+=Math.abs(e);
    const eMoney=Math.max(0,Math.expm1(y[i]))-r.revenue;
    sqMoney+=eMoney*eMoney;absMoney+=Math.abs(eMoney);sst+=(r.revenue-avg)**2;
  });
  const n=test.length, positives=tp+fn;
  const pct = v => +(100*v).toFixed(2);
  console.log(JSON.stringify({
    prueba: n, matriz_confusion:{tp,tn,fp,fn}, accuracy_pct:pct((tp+tn)/n), f1_pct:pct(2*tp/(2*tp+fp+fn)),
    recall_pct:pct(tp/positives), especificidad_pct:pct(tn/(tn+fp)), accuracy_balanceada_pct:pct((tp/positives+tn/(tn+fp))/2),
    baseline_siempre_positivo:{accuracy_pct:pct(positives/n),f1_pct:pct(2*positives/(n+positives))},
    regresion:{rmse_log:Math.sqrt(sqLog/n),mae_log:absLog/n,rmse_importe:Math.sqrt(sqMoney/n),mae_importe:absMoney/n,r2_importe:1-sqMoney/sst}
  },null,2));
  tf.dispose([input,rev,prob]); model.dispose();
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
