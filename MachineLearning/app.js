const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const CSV_PATH = path.join(__dirname, 'data', 'peliculas.csv');
const PUBLIC_DIR = path.join(__dirname, 'public');

const EXPECTED_HEADERS = ['pelicula_id', 'budget', 'runtime', 'release_year', 'revenue'];

function isPositiveInteger(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return false;
  const str = String(value).trim();
  if (!/^\d+$/.test(str)) return false;
  const num = Number(str);
  return Number.isSafeInteger(num) && num > 0;
}

function loadAndValidateDataset(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`No se encontró el archivo fuente en: ${filePath}`);
  }

  const rawContent = fs.readFileSync(filePath, 'utf8').trim();
  const lines = rawContent.split(/\r?\n/);

  if (lines.length < 2) {
    throw new Error('El archivo peliculas.csv está vacío o no contiene registros.');
  }

  const headers = lines[0].split(',').map((h) => h.trim());
  if (
    headers.length !== EXPECTED_HEADERS.length ||
    !EXPECTED_HEADERS.every((h, idx) => h === headers[idx])
  ) {
    throw new Error(
      `Encabezados inválidos. Esperados: [${EXPECTED_HEADERS.join(', ')}], recibidos: [${headers.join(', ')}]`
    );
  }

  const seenIds = new Set();
  const validRows = [];
  const invalidRows = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const cols = line.split(',').map((c) => c.trim());
    if (cols.length !== 5) {
      invalidRows.push({ linea: i + 1, motivo: 'Número incorrecto de columnas' });
      continue;
    }

    const [pelicula_id, budget, runtime, release_year, revenue] = cols;

    if (
      !isPositiveInteger(pelicula_id) ||
      !isPositiveInteger(budget) ||
      !isPositiveInteger(runtime) ||
      !isPositiveInteger(release_year) ||
      !isPositiveInteger(revenue)
    ) {
      invalidRows.push({
        linea: i + 1,
        pelicula_id,
        motivo: 'Algún campo no es un entero positivo válido'
      });
      continue;
    }

    const idNum = Number(pelicula_id);
    if (seenIds.has(idNum)) {
      invalidRows.push({
        linea: i + 1,
        pelicula_id: idNum,
        motivo: 'pelicula_id duplicado'
      });
      continue;
    }

    seenIds.add(idNum);
    validRows.push({
      pelicula_id: idNum,
      budget: Number(budget),
      runtime: Number(runtime),
      release_year: Number(release_year),
      revenue: Number(revenue)
    });
  }

  return { validRows, invalidRows };
}

function buildSummary(validRows, invalidRows) {
  const total = validRows.length;
  if (total === 0) {
    throw new Error('No existen registros válidos tras la validación.');
  }

  let sumBudget = 0;
  let sumRevenue = 0;
  let sumRuntime = 0;
  let minYear = Infinity;
  let maxYear = -Infinity;

  for (const row of validRows) {
    sumBudget += row.budget;
    sumRevenue += row.revenue;
    sumRuntime += row.runtime;
    if (row.release_year < minYear) minYear = row.release_year;
    if (row.release_year > maxYear) maxYear = row.release_year;
  }

  return {
    avance: '01 — Extracción y lectura de fuente de conocimiento (sin entrenamiento)',
    fuente: 'peliculas.csv (TMDB_financial_sin_alertas.csv — Transformación 03 Pentaho)',
    registros_validos: total,
    registros_invalidos: invalidRows.length,
    ids_unicos: total,
    rango_anios: { min: minYear, max: maxYear },
    promedios: {
      budget: Math.round(sumBudget / total),
      revenue: Math.round(sumRevenue / total),
      runtime_min: Number((sumRuntime / total).toFixed(1))
    },
    totales: {
      budget: sumBudget,
      revenue: sumRevenue
    },
    esquema: {
      trazabilidad: ['pelicula_id'],
      entradas_propuestas: ['budget', 'runtime', 'release_year'],
      objetivo_supervisado: ['revenue']
    },
    muestra_cinco_filas: validRows.slice(0, 5)
  };
}

// Ejecución principal
let dataset;
let summary;

try {
  dataset = loadAndValidateDataset(CSV_PATH);
  summary = buildSummary(dataset.validRows, dataset.invalidRows);
} catch (err) {
  console.error(`[ERROR DE VALIDACIÓN]: ${err.message}`);
  process.exit(1);
}

// Modo verificación: npm run check
if (process.argv.includes('--check')) {
  console.log('=== VERIFICACIÓN AVANCE 01: TMDB REVENUE PREDICTOR ===');
  console.log(`Archivo fuente      : ${CSV_PATH}`);
  console.log(`Registros válidos   : ${summary.registros_validos}`);
  console.log(`Registros inválidos : ${summary.registros_invalidos}`);
  console.log(`IDs únicos          : ${summary.ids_unicos}`);
  console.log(`Rango release_year  : ${summary.rango_anios.min} - ${summary.rango_anios.max}`);
  console.log(`Budget promedio     : $${summary.promedios.budget.toLocaleString('en-US')}`);
  console.log(`Revenue promedio    : $${summary.promedios.revenue.toLocaleString('en-US')}`);
  console.log(`Runtime promedio    : ${summary.promedios.runtime_min} min`);
  console.log('Validación completada exitosamente (sin tensores ni entrenamiento).');
  process.exit(0);
}

// Servidor HTTP nativo: npm start
const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/api/resumen') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(summary, null, 2));
    return;
  }

  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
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

  if (req.method === 'GET' && req.url === '/styles.css') {
    const cssPath = path.join(PUBLIC_DIR, 'styles.css');
    fs.readFile(cssPath, 'utf8', (err, content) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('CSS no encontrado');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
      res.end(content);
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Ruta no encontrada');
});

server.listen(PORT, () => {
  console.log(`TMDB Revenue Predictor (Avance 01) activo en http://localhost:${PORT}`);
  console.log('Presiona Ctrl+C para detener el servidor.');
});