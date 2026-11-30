const http = require('http');
const fs = require('fs');
const path = require('path');
const tf = require('@tensorflow/tfjs');
const { handleCatalog } = require('./catalogo');
const { handleExperiment } = require('./experiment-api');
const { handleAudit } = require('./audit-v221');
const { handleLab } = require('./lab-api');
const { TOP_GENRES, extractFeatureVector, loadAndValidateDataset } = require('./dataset');

const PORT = 3000;
const CSV_PATH = path.join(__dirname, 'data', 'peliculas.csv');
const PUBLIC_DIR = path.join(__dirname, 'public');
const MODEL_DIR = path.join(__dirname, 'model');

function buildSummary(validRows, invalidRows) {
  const total = validRows.length;
  if (total === 0) {
    throw new Error('No existen registros válidos tras la validación.');
  }

  let sumBudget = 0;
  let sumRevenue = 0;
  let sumRuntime = 0;
  let profitableCount = 0;
  let minYear = Infinity;
  let maxYear = -Infinity;

  for (const row of validRows) {
    sumBudget += row.budget;
    sumRevenue += row.revenue;
    sumRuntime += row.runtime;
    if (row.profitable === 1) profitableCount++;
    if (row.release_year < minYear) minYear = row.release_year;
    if (row.release_year > maxYear) maxYear = row.release_year;
  }

  const destacados = validRows
    .filter((r) => r.budget >= 20000000 && r.release_year >= 2010)
    .slice(0, 10);

  return {
    avance: 'Entrega Final Pro — Predictor Financiero y de Rentabilidad (TensorFlow.js)',
    fuente: 'data/peliculas.csv (Dataset TMDB Depurado)',
    registros_validos: total,
    registros_invalidos: invalidRows.length,
    ids_unicos: total,
    tasa_rentabilidad_historica: Number(((profitableCount / total) * 100).toFixed(1)),
    rango_anios: { min: minYear, max: maxYear },
    promedios: {
      budget: Math.round(sumBudget / total),
      revenue: Math.round(sumRevenue / total),
      runtime_min: Number((sumRuntime / total).toFixed(1))
    },
    muestra_peliculas: destacados.length > 0 ? destacados : validRows.slice(0, 10)
  };
}

function generateFactorInsights(input, prob, roi) {
  const insights = [];

  if ([5, 6, 7].includes(input.release_month)) {
    insights.push({ tipo: 'positivo', texto: 'Estreno en mayo–julio: temporada alta según la regla del escenario.' });
  } else if ([11, 12].includes(input.release_month)) {
    insights.push({ tipo: 'positivo', texto: 'Estreno en noviembre–diciembre: temporada alta según la regla del escenario.' });
  } else if ([1, 2, 9].includes(input.release_month)) {
    insights.push({ tipo: 'riesgo', texto: 'Estreno en enero, febrero o septiembre: regla orientativa de estacionalidad.' });
  }

  if (input.budget >= 100000000) {
    insights.push({ tipo: 'riesgo', texto: 'Presupuesto ≥100 millones: se requieren ingresos mayores al presupuesto para superar el umbral del modelo.' });
  } else if (input.budget <= 15000000 && (input.genres.includes('Horror') || input.genres.includes('Comedy'))) {
    insights.push({ tipo: 'positivo', texto: 'Escenario de bajo presupuesto en terror o comedia; regla orientativa.' });
  }

  if (input.has_homepage && input.has_tagline) {
    insights.push({ tipo: 'positivo', texto: 'Web y tagline registrados: dos variables de entrada presentes.' });
  } else if (!input.has_homepage && !input.has_tagline) {
    insights.push({ tipo: 'riesgo', texto: 'Web y tagline no registrados; esto no demuestra ausencia de marketing.' });
  }

  if (input.is_english) {
    insights.push({ tipo: 'positivo', texto: 'Idioma original inglés: indicador binario presente.' });
  } else {
    insights.push({ tipo: 'neutro', texto: 'Idioma original distinto del inglés: indicador binario ausente.' });
  }

  if (input.genres.includes('Animation') || input.genres.includes('Family') || input.genres.includes('Adventure')) {
    insights.push({ tipo: 'positivo', texto: 'Incluye animación, aventura o familia; regla orientativa de género.' });
  }

  return insights.slice(0, 4);
}

function findComparableMovies(validRows, budget, genres) {
  const minB = budget * 0.55;
  const maxB = budget * 1.65;

  return validRows
    .filter((r) => r.budget >= minB && r.budget <= maxB && r.genres_list.some((g) => genres.includes(g)))
    .sort((a, b) => Math.abs(a.budget - budget) - Math.abs(b.budget - budget))
    .slice(0, 4)
    .map((r) => ({
      pelicula_id: r.pelicula_id,
      title: r.title,
      release_year: r.release_year,
      genres_raw: r.genres_raw,
      budget: r.budget,
      revenue: r.revenue,
      roi_real: r.roi_real,
      profitable: r.profitable
    }));
}

function createFileSystemLoadHandler(dirPath) {
  const modelJsonPath = path.join(dirPath, 'model.json');
  const weightsBinPath = path.join(dirPath, 'weights.bin');

  const modelJson = JSON.parse(fs.readFileSync(modelJsonPath, 'utf8'));
  const weightBuffer = fs.readFileSync(weightsBinPath);
  const weightData = weightBuffer.buffer.slice(
    weightBuffer.byteOffset,
    weightBuffer.byteOffset + weightBuffer.byteLength
  );

  return tf.io.fromMemory({
    modelTopology: modelJson.modelTopology,
    weightSpecs: modelJson.weightsManifest[0].weights,
    weightData
  });
}

let dataset;
let summary;

try {
  dataset = loadAndValidateDataset(CSV_PATH);
  summary = buildSummary(dataset.validRows, dataset.invalidRows);
} catch (err) {
  console.error(`[ERROR DE VALIDACIÓN]: ${err.message}`);
  process.exit(1);
}

if (process.argv.includes('--check')) {
  console.log('=== VERIFICACIÓN ENTREGA FINAL PRO: TMDB PREDICTOR ===');
  console.log(`Archivo fuente        : ${CSV_PATH}`);
  console.log(`Registros válidos     : ${summary.registros_validos}`);
  console.log(`Registros filtrados   : ${summary.registros_invalidos}`);
  console.log(`Tasa rentabilidad     : ${summary.tasa_rentabilidad_historica}%`);
  console.log(`Rango release_year    : ${summary.rango_anios.min} - ${summary.rango_anios.max}`);
  console.log(`Budget promedio       : $${summary.promedios.budget.toLocaleString('en-US')}`);
  console.log(`Revenue promedio      : $${summary.promedios.revenue.toLocaleString('en-US')}`);
  console.log(`Modelo entrenado      : ${fs.existsSync(path.join(MODEL_DIR, 'model.json')) ? 'SÍ' : 'NO (ejecuta node train.js)'}`);
  process.exit(0);
}

async function startServer() {
  let trainedModel = null;
  let modelMetadata = null;

  const modelJsonPath = path.join(MODEL_DIR, 'model.json');
  const normParamsPath = path.join(MODEL_DIR, 'norm_params.json');

  if (fs.existsSync(modelJsonPath) && fs.existsSync(normParamsPath)) {
    trainedModel = await tf.loadLayersModel(createFileSystemLoadHandler(MODEL_DIR));
    modelMetadata = JSON.parse(fs.readFileSync(normParamsPath, 'utf8'));
    console.log('Modelo TensorFlow.js Multi-Rama cargado correctamente desde ./model/');
  } else {
    console.warn('[AVISO] Modelo no encontrado en ./model/. Ejecuta "node train.js" antes de iniciar.');
  }

  const server = http.createServer((req, res) => {
    const parsedUrl = new URL(req.url, 'http://127.0.0.1');
    if (handleLab(req, res, parsedUrl)) return;
    if (handleAudit(req, res, parsedUrl)) return;
    if (handleExperiment(req, res, parsedUrl)) return;
    if (handleCatalog(req, res, parsedUrl)) return;

    if (req.method === 'GET' && parsedUrl.pathname === '/api/resumen') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(summary, null, 2));
      return;
    }

    if (req.method === 'GET' && parsedUrl.pathname === '/api/metricas') {
      if (!modelMetadata) {
        res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Modelo aún no entrenado. Ejecuta node train.js.' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(modelMetadata, null, 2));
      return;
    }

    if (req.method === 'GET' && parsedUrl.pathname === '/api/buscar') {
      const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
      const resultados = q.length === 0
        ? summary.muestra_peliculas
        : dataset.validRows
            .filter((r) => r.title.toLowerCase().includes(q) || r.genres_raw.toLowerCase().includes(q))
            .slice(0, 12);

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ total: resultados.length, resultados }));
      return;
    }

    if (req.method === 'POST' && parsedUrl.pathname === '/api/predecir') {
      if (!trainedModel || !modelMetadata) {
        res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Modelo no disponible. Ejecuta node train.js.' }));
        return;
      }

      let body = '';
      let bytes = 0;
      let tooLarge = false;
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        bytes += Buffer.byteLength(chunk);
        if (bytes > 65536) { tooLarge = true; body = ''; return; }
        if (!tooLarge) body += chunk;
      });

      req.on('end', () => {
        if (tooLarge) {
          res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({error: 'Petición demasiado grande.'}));
        }
        try {
          const payload = JSON.parse(body);
          const budget = Number(payload.budget);
          const runtime = Number(payload.runtime);
          const releaseYear = Number(payload.release_year);
          const releaseMonth = Number(payload.release_month);
          const numCompanies = Number(payload.num_companies);
          const isEnglish = Boolean(payload.is_english);
          const hasHomepage = Boolean(payload.has_homepage);
          const hasTagline = Boolean(payload.has_tagline);
          const genresList = Array.isArray(payload.genres)
            ? [...new Set(payload.genres.filter((g) => TOP_GENRES.includes(g)))]
            : [];

          const errores = [];
          if (['is_english', 'has_homepage', 'has_tagline'].some(k => typeof payload[k] !== 'boolean')) errores.push('Los indicadores deben ser booleanos.');
          if (!Number.isFinite(budget) || budget < 10000 || budget > 500000000) {
            errores.push('El presupuesto debe estar entre $10,000 y $500,000,000 USD.');
          }
          if (!Number.isFinite(runtime) || runtime < 40 || runtime > 300) {
            errores.push('La duración debe estar entre 40 y 300 minutos.');
          }
          if (!Number.isFinite(releaseYear) || releaseYear < 1914 || releaseYear > 2035) {
            errores.push('El año de estreno debe estar entre 1914 y 2035.');
          }
          if (!Number.isInteger(releaseMonth) || releaseMonth < 1 || releaseMonth > 12) {
            errores.push('Selecciona un mes de estreno válido (1 a 12).');
          }
          if (!Number.isInteger(numCompanies) || numCompanies < 1 || numCompanies > 30) {
            errores.push('El número de productoras debe ser un entero entre 1 y 30.');
          }
          if (genresList.length === 0) {
            errores.push('Debes seleccionar al menos 1 género cinematográfico.');
          }
          if (genresList.length > 5) {
            errores.push('Selecciona un máximo de 5 géneros.');
          }

          if (errores.length > 0) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: errores[0], detalles: errores }));
            return;
          }

          const entradaObj = {
            budget,
            runtime,
            release_year: releaseYear,
            release_month: releaseMonth,
            num_companies: numCompanies,
            is_english: isEnglish,
            has_homepage: hasHomepage,
            has_tagline: hasTagline,
            genres: genresList
          };

          const rawFeatures = extractFeatureVector({
            ...entradaObj,
            genres_list: genresList
          });

          const { means, stds } = modelMetadata.normalizacion;
          const normFeatures = rawFeatures.map((val, idx) => (val - means[idx]) / stds[idx]);

          const resultado = tf.tidy(() => {
            const inputTensor = tf.tensor2d([normFeatures]);
            const [revOut, probOut] = trainedModel.predict(inputTensor);
            const logRev = revOut.dataSync()[0];
            const probRentable = probOut.dataSync()[0];

            const revenueEstimado = Math.max(0, Math.round(Math.expm1(logRev)));
            const probabilidadPorcentaje = Number((probRentable * 100).toFixed(1));
            return { revenueEstimado, probabilidadPorcentaje };
          });

          if (!Number.isFinite(resultado.revenueEstimado) || !Number.isFinite(resultado.probabilidadPorcentaje)) throw new Error('Predicción no finita');
          const roiEstimado = Number((((resultado.revenueEstimado - budget) / budget) * 100).toFixed(1));
          const factores = generateFactorInsights(entradaObj, resultado.probabilidadPorcentaje, roiEstimado);
          const comparables = findComparableMovies(dataset.validRows, budget, genresList);

          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({
            entrada: entradaObj,
            prediccion: {
              revenue_estimado_usd: resultado.revenueEstimado,
              roi_estimado_porcentaje: roiEstimado,
              probabilidad_rentabilidad_porcentaje: resultado.probabilidadPorcentaje
            },
            factores,
            comparables
          }, null, 2));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'JSON mal formado en la petición.' }));
        }
      });
      return;
    }

    if (req.method === 'GET' && (parsedUrl.pathname === '/' || parsedUrl.pathname === '/index.html')) {
      const htmlPath = path.join(PUBLIC_DIR, 'index.html');
      fs.readFile(htmlPath, 'utf8', (err, content) => {
        if (err) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Error interno al leer index.html');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(content);
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Ruta no encontrada');
  });

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`TMDB Revenue & Profitability Predictor (Entrega Final Pro) activo en http://localhost:${PORT}`);
  });
}

startServer().catch(err => { console.error('No se pudo iniciar:', err.message); process.exitCode = 1; });