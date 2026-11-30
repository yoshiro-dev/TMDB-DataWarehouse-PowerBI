const fs = require('fs');

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

const TOP_GENRES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime',
  'Documentary', 'Drama', 'Family', 'Fantasy', 'Horror',
  'Romance', 'Science Fiction', 'Thriller'
];

function extractFeatureVector(row) {
  const logBudget = Math.log1p(row.budget);
  const runtime = row.runtime;
  const logBudgetPerMin = Math.log1p(row.budget / Math.max(1, runtime));
  const releaseYear = row.release_year;
  const releaseMonth = row.release_month || 6;
  const isPeakSeason = [5, 6, 7, 11, 12].includes(releaseMonth) ? 1 : 0;
  const isEnglish = row.is_english ? 1 : 0;
  const logCompanies = Math.log1p(Math.max(1, row.num_companies || 1));
  const hasHomepage = row.has_homepage ? 1 : 0;
  const hasTagline = row.has_tagline ? 1 : 0;
  const genreCount = Math.max(1, row.genres_list.length);

  const genreFlags = TOP_GENRES.map((g) => (row.genres_list.includes(g) ? 1 : 0));

  return [
    logBudget,
    runtime,
    logBudgetPerMin,
    releaseYear,
    releaseMonth,
    isPeakSeason,
    isEnglish,
    logCompanies,
    hasHomepage,
    hasTagline,
    genreCount,
    ...genreFlags
  ];
}

function loadAndValidateDataset(csvPath) {
  if (!fs.existsSync(csvPath)) {
    throw new Error(`Archivo no encontrado en ${csvPath}`);
  }

  const rawContent = fs.readFileSync(csvPath, 'utf8');
  const lines = rawContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('El archivo CSV está vacío o no tiene encabezados.');
  }

  const headers = parseCSVLine(lines[0]).map((h) => h.trim());
  const idxMap = {};
  headers.forEach((h, i) => {
    idxMap[h] = i;
  });

  const validRows = [];
  const invalidRows = [];
  const seenIds = new Set();

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i]);
    const id = Number(cols[idxMap['id'] ?? idxMap['pelicula_id']]);
    const title = (cols[idxMap['title']] || '').trim() || `Película #${id}`;
    const budget = Number(cols[idxMap['budget']]);
    const revenue = Number(cols[idxMap['revenue']]);
    const runtime = Number(cols[idxMap['runtime']]);
    const releaseYear = Number(cols[idxMap['release_year']]);
    const releaseDate = (cols[idxMap['release_date']] || '').trim();
    const originalLang = (cols[idxMap['original_language']] || 'en').trim();
    const genresRaw = (cols[idxMap['genres']] || '').trim();
    const companiesRaw = (cols[idxMap['production_companies']] || '').trim();
    const homepageRaw = (cols[idxMap['homepage']] || '').trim();
    const taglineRaw = (cols[idxMap['tagline']] || '').trim();
    const voteCount = idxMap['vote_count'] !== undefined ? Number(cols[idxMap['vote_count']]) : 100;

    if (
      !Number.isFinite(id) || seenIds.has(id) ||
      !Number.isFinite(budget) || budget < 10000 ||
      !Number.isFinite(revenue) || revenue < 10000 ||
      !Number.isFinite(runtime) || runtime < 40 || runtime > 320 ||
      !Number.isFinite(releaseYear) || releaseYear < 1914 || releaseYear > 2035 ||
      (Number.isFinite(voteCount) && voteCount < 10)
    ) {
      invalidRows.push({ line: i + 1, id, title, budget, revenue });
      continue;
    }

    seenIds.add(id);

    let releaseMonth = 6;
    if (/^\d{4}-\d{2}-\d{2}/.test(releaseDate)) {
      const m = Number(releaseDate.slice(5, 7));
      if (m >= 1 && m <= 12) releaseMonth = m;
    }

    const genresList = genresRaw
      ? genresRaw.split(',').map((g) => g.trim()).filter(Boolean)
      : [];
    const numCompanies = companiesRaw
      ? companiesRaw.split(',').map((c) => c.trim()).filter(Boolean).length
      : 1;

    validRows.push({
      pelicula_id: id,
      title,
      budget,
      revenue,
      runtime,
      release_year: releaseYear,
      release_month: releaseMonth,
      is_english: originalLang === 'en',
      num_companies: Math.max(1, numCompanies),
      has_homepage: homepageRaw.length > 0,
      has_tagline: taglineRaw.length > 0,
      genres_raw: genresRaw || 'Sin género',
      genres_list: genresList,
      profitable: revenue > budget ? 1 : 0,
      roi_real: Number((((revenue - budget) / budget) * 100).toFixed(1))
    });
  }

  return { validRows, invalidRows };
}

module.exports = {
  TOP_GENRES,
  extractFeatureVector,
  loadAndValidateDataset
};