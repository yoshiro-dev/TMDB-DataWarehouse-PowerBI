const fs = require('fs');
const path = require('path');
const tf = require('@tensorflow/tfjs');
const { TOP_GENRES, extractFeatureVector, loadAndValidateDataset } = require('./dataset');

const CSV_PATH = path.join(__dirname, 'data', 'peliculas.csv');
const MODEL_DIR = path.join(__dirname, 'model');

function shuffleSeeded(array, seed = 42) {
  const arr = array.slice();
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function saveModelToFileSystem(model, dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  return model.save(
    tf.io.withSaveHandler(async (artifacts) => {
      const modelJson = {
        modelTopology: artifacts.modelTopology,
        format: artifacts.format,
        generatedBy: artifacts.generatedBy,
        convertedBy: artifacts.convertedBy,
        weightsManifest: [
          {
            paths: ['./weights.bin'],
            weights: artifacts.weightSpecs
          }
        ]
      };
      fs.writeFileSync(path.join(dirPath, 'model.json'), JSON.stringify(modelJson, null, 2));
      fs.writeFileSync(path.join(dirPath, 'weights.bin'), Buffer.from(artifacts.weightData));
      return {
        modelArtifactsInfo: {
          dateSaved: new Date(),
          modelTopologyType: 'JSON'
        }
      };
    })
  );
}

async function train() {
  console.log('=== ENTRENAMIENTO AVANZADO: RED NEURONAL MULTI-SALIDA (TENSORFLOW.JS) ===');
  const { validRows, invalidRows } = loadAndValidateDataset(CSV_PATH);
  console.log(`Registros comerciales válidos : ${validRows.length}`);
  console.log(`Registros filtrados (ruido)   : ${invalidRows.length}`);

  const shuffled = shuffleSeeded(validRows, 2026);
  const splitIdx = Math.floor(shuffled.length * 0.8);
  const trainRows = shuffled.slice(0, splitIdx);
  const testRows = shuffled.slice(splitIdx);

  const XTrainRaw = trainRows.map(extractFeatureVector);
  const XTestRaw = testRows.map(extractFeatureVector);

  const numFeatures = XTrainRaw[0].length;
  const means = new Array(numFeatures).fill(0);
  const stds = new Array(numFeatures).fill(1);

  for (let j = 0; j < numFeatures; j++) {
    let sum = 0;
    for (let i = 0; i < XTrainRaw.length; i++) sum += XTrainRaw[i][j];
    means[j] = sum / XTrainRaw.length;

    let sqSum = 0;
    for (let i = 0; i < XTrainRaw.length; i++) {
      const diff = XTrainRaw[i][j] - means[j];
      sqSum += diff * diff;
    }
    const std = Math.sqrt(sqSum / XTrainRaw.length);
    stds[j] = std > 1e-8 ? std : 1;
  }

  const normalize = (matrix) =>
    matrix.map((row) => row.map((val, j) => (val - means[j]) / stds[j]));

  const XTrainNorm = normalize(XTrainRaw);
  const XTestNorm = normalize(XTestRaw);

  const yTrainRev = trainRows.map((r) => [Math.log1p(r.revenue)]);
  const yTestRev = testRows.map((r) => [Math.log1p(r.revenue)]);

  const yTrainProb = trainRows.map((r) => [r.profitable]);
  const yTestProb = testRows.map((r) => [r.profitable]);

  const input = tf.input({ shape: [numFeatures] });
  const d1 = tf.layers.dense({ units: 96, activation: 'relu', kernelRegularizer: tf.regularizers.l2({ l2: 0.001 }) }).apply(input);
  const bn1 = tf.layers.batchNormalization().apply(d1);
  const drop1 = tf.layers.dropout({ rate: 0.25 }).apply(bn1);

  const d2 = tf.layers.dense({ units: 48, activation: 'relu', kernelRegularizer: tf.regularizers.l2({ l2: 0.001 }) }).apply(drop1);
  const drop2 = tf.layers.dropout({ rate: 0.15 }).apply(d2);

  // Rama especializada en Regresión de Recaudación
  const branchRev = tf.layers.dense({ units: 24, activation: 'relu' }).apply(drop2);
  const outputRevenue = tf.layers.dense({ units: 1, activation: 'linear', name: 'revenue_out' }).apply(branchRev);

  // Rama especializada en Clasificación de Rentabilidad
  const branchProb = tf.layers.dense({ units: 24, activation: 'relu' }).apply(drop2);
  const outputProfit = tf.layers.dense({ units: 1, activation: 'sigmoid', name: 'profit_out' }).apply(branchProb);

  const model = tf.model({ inputs: input, outputs: [outputRevenue, outputProfit] });

model.compile({
    optimizer: tf.train.adam(0.0015),
    loss: {
      revenue_out: tf.losses.huberLoss,
      profit_out: 'binaryCrossentropy'
    },
    lossWeights: {
      revenue_out: 0.6,
      profit_out: 1.0
    },
    metrics: {
      revenue_out: ['mae'],
      profit_out: ['accuracy']
    }
  });

  const xTrTensor = tf.tensor2d(XTrainNorm);
  const yTrRevTensor = tf.tensor2d(yTrainRev);
  const yTrProbTensor = tf.tensor2d(yTrainProb);

  console.log('Entrenando red neuronal multi-rama (60 épocas)...');
  await model.fit(xTrTensor, [yTrRevTensor, yTrProbTensor], {
    epochs: 60,
    batchSize: 64,
    validationSplit: 0.15,
    verbose: 0,
    callbacks: {
      onEpochEnd: (epoch, logs) => {
        if ((epoch + 1) % 15 === 0) {
          const trainAcc = logs.profit_out_acc ?? logs.acc ?? 0;
          console.log(
            `Época ${epoch + 1}/60 | Loss Total: ${logs.loss.toFixed(4)} | Val Loss: ${logs.val_loss.toFixed(4)} | Train Acc: ${(trainAcc * 100).toFixed(2)}%`
          );
        }
      }
    }
  });

  const xTeTensor = tf.tensor2d(XTestNorm);
  const [predRevTensor, predProbTensor] = model.predict(xTeTensor);
  const predRevArr = predRevTensor.dataSync();
  const predProbArr = predProbTensor.dataSync();

  let correct = 0;
  let tp = 0, fp = 0, tn = 0, fn = 0;
  let sqErrLog = 0;
  let absErrLog = 0;

  for (let i = 0; i < testRows.length; i++) {
    const actualProb = yTestProb[i][0];
    const predProb = predProbArr[i] >= 0.5 ? 1 : 0;
    if (predProb === actualProb) correct++;
    if (predProb === 1 && actualProb === 1) tp++;
    if (predProb === 1 && actualProb === 0) fp++;
    if (predProb === 0 && actualProb === 0) tn++;
    if (predProb === 0 && actualProb === 1) fn++;

    const err = predRevArr[i] - yTestRev[i][0];
    sqErrLog += err * err;
    absErrLog += Math.abs(err);
  }

  const accuracy = Number(((correct / testRows.length) * 100).toFixed(2));
  const precision = Number(((tp / Math.max(1, tp + fp)) * 100).toFixed(2));
  const recall = Number(((tp / Math.max(1, tp + fn)) * 100).toFixed(2));
  const f1 = Number(((2 * precision * recall) / Math.max(1, precision + recall)).toFixed(2));
  const rmseLog = Number(Math.sqrt(sqErrLog / testRows.length).toFixed(4));
  const maeLog = Number((absErrLog / testRows.length).toFixed(4));

  await saveModelToFileSystem(model, MODEL_DIR);

  const featureNames = [
    'log_budget', 'runtime', 'log_budget_per_min', 'release_year',
    'release_month', 'is_peak_season', 'is_english', 'log_companies',
    'has_homepage', 'has_tagline', 'genre_count',
    ...TOP_GENRES.map((g) => `genre_${g}`)
  ];

  const metadata = {
    version: 'Entrega Final Pro — Multi-Branch Neural Network (TensorFlow.js)',
    fecha_entrenamiento: new Date().toISOString(),
    dataset: {
      total_validos: validRows.length,
      entrenamiento_80: trainRows.length,
      prueba_20: testRows.length
    },
    arquitectura: {
      tipo: 'Multi-Branch MLP (Dense 96 + BatchNorm -> Dense 48 -> Ramas Regresión/Clasificación)',
      entradas_count: numFeatures,
      features: featureNames,
      salidas: ['revenue_estimado_usd', 'probabilidad_rentabilidad']
    },
    metricas_test: {
      clasificacion_rentabilidad: {
        accuracy_porcentaje: accuracy,
        precision_porcentaje: precision,
        recall_porcentaje: recall,
        f1_score_porcentaje: f1,
        matriz_confusion: { tp, fp, tn, fn }
      },
      regresion_recaudacion: {
        rmse_log: rmseLog,
        mae_log: maeLog
      }
    },
    normalizacion: {
      means,
      stds
    }
  };

  fs.writeFileSync(path.join(MODEL_DIR, 'norm_params.json'), JSON.stringify(metadata, null, 2));
  console.log('\n=== MÉTRICAS FINALES EN CONJUNTO DE PRUEBA (20%) ===');
  console.log(`Accuracy Rentabilidad : ${accuracy}% (F1-Score: ${f1}%)`);
  console.log(`Matriz Confusión      : TP=${tp}, TN=${tn}, FP=${fp}, FN=${fn}`);
  console.log(`RMSE Log-Revenue      : ${rmseLog} | MAE Log-Revenue: ${maeLog}`);
  console.log('Artefactos guardados en ./model/');
}

train().catch((err) => {
  console.error('Error durante el entrenamiento:', err);
  process.exit(1);
});