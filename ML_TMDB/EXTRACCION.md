# ML_TMDB 2.1.0 — extracción y catálogo

Esta actualización es incremental respecto al commit `be955cf` (2.0.1). Mantiene `data/peliculas.csv`, `dataset.js`, `train.js`, `evaluate.js` y los tres archivos originales de `model/` byte por byte. El predictor actual sigue usando 8,748 registros aceptados; **no ejecuta un nuevo entrenamiento**. No ejecutar `npm run train` hasta preparar el entrenamiento v2.2: el script original sobrescribe los pesos.

## Instalar y usar

Node.js 22.13 o posterior para `node:sqlite` (SQLite integrado, FTS5). En Windows, desde `ML_TMDB`:

```powershell
node -v
npm ci
npm run test:extract
$fuente = "$env:USERPROFILE\OneDrive\Equipo Huitlacoche\ML_PROYECTO-ECBD\salida_tmdb\recuperacion\TMDB_recuperado.csv"
npm run extract -- "$fuente"
npm run check
npm run evaluate
npm start
```

Abrir http://localhost:3000/catalogo para el catálogo completo y http://localhost:3000 para el predictor. La búsqueda es por palabras/prefijos en título, título original, género, productora, país y palabras clave. Filtros por año, idioma original y disponibilidad financiera; paginación de 25 registros. No es una búsqueda difusa ni recomendación neuronal. No se necesita PostgreSQL para esta etapa; SQLite es un índice local derivado, no sustituye el DW. El CSV original sigue siendo la fuente de 33 campos; se indexan 18 columnas de consulta.

La extracción es por streaming (incluye campos citados, comas y saltos de línea), valida encabezados y unicidad de ID con SQLite, registra SHA-256 y escribe en una carpeta temporal. Si existe `data/generated/`, detiene el proceso para evitar sobrescribirlo. La salida aparece únicamente al completar la extracción. Reserva al menos 1 GB libre además de la fuente. Mantener `data/generated/` y el CSV de 700 MB fuera de GitHub.

## Salidas regenerables

| Archivo | Función |
|---|---|
| `catalogo.sqlite` | Índice SQLite/FTS5, 1,537,338 películas |
| `financial_candidates.csv` | Cohorte financiera amplia, con alertas y periodos |
| `financial_sin_alertas.csv` | Cohorte de sensibilidad, no filtro automático definitivo |
| `financial_excluidas.csv` | IDs con ambos importes que no cumplen estado/fecha y motivos |
| `auditoria.json` | Conteos, reglas, huella de fuente, tiempos y solapamiento con el modelo anterior |

## Criterios y resultados observados

Fuente: TMDB_recuperado.csv, 700,787,663 bytes, 33 campos. SHA-256 `4685f1b3ac94ffb1bdbf8e9f6a25e3905e85ef59f2760622eb01eca08476a394`.

Criterio amplio: `budget_known=Y`, `revenue_known=Y`, importes enteros positivos, estado `Released`, fecha ISO coherente con el año (1888 al 2026-11-26). Los ceros de importes desconocidos se representan como NULL en SQLite. No se usa mínimo de votos, ingresos o duración como requisito. Se conservan alertas por presupuesto <1000 o >=300 millones, ingresos <=100, ROI >=100 (proporción), igualdad de importes, duración desconocida o >600, falta de IMDb, inconsistencia de cálculo y estreno desde 2024. No implican fraude ni se eliminan automáticamente.

| Indicador | Filas |
|---|---:|
| Catálogo | 1,537,338 |
| Ambos importes conocidos positivos | 18,778 |
| Candidatas ETL original | 11,295 |
| Elegibles amplias | 14,326 |
| Sin alertas nuevas | 9,762 |
| Con al menos una alerta | 4,564 |
| Incluidas del modelo 2.0.1 | 8,748 |
| Nuevas frente a 2.0.1 | 5,578 |
| Excluidas por estado/fecha | 4,452 |

Los 9,762 sin alertas no equivalen a las 9,808 de la auditoría ETL original: reglas y universo distintos. Las alertas se solapan. Clasificación positiva = ingresos > presupuesto, 8,601; negativa (incluye igualdad) = 5,725. No equivale a utilidad neta. Los importes no se han verificado por moneda, inflación o fuentes externas. Hay sesgo de selección incluso después de ampliar la cohorte.

### Partición propuesta (aún sin entrenar)

| Bloque | Años | Filas |
|---|---|---:|
| Entrenamiento | hasta 2018 | 10,407 |
| Validación | 2019–2020 | 758 |
| Prueba | 2021–2023 | 1,579 |
| Reserva | 2024–2026 | 1,582 |

Se ajustará la normalización e imputación únicamente con entrenamiento. Las películas recientes quedan en reserva por ingresos potencialmente incompletos. La futura comparación con v2.0.1 debe usar una prueba común sin solapamiento con sus datos de entrenamiento; su prueba aleatoria original no es una evaluación temporal independiente. Para un benchmark riguroso se reentrenará también la arquitectura antigua con la nueva separación cronológica. No prometer mejoras de exactitud antes de evaluar. No introducir ingresos, ROI, votos ni popularidad como entradas previas al estreno. Auditar disponibilidad temporal de productoras, web y tagline.

## Comprobaciones

Node.js 22.16: extracción real completa, pruebas de parser (4/4), consultas FTS y filtros, API local, validación de rango inválido, evaluación original reproducida (accuracy 71.14%, F1 80.55%, R² 0.339), integridad SQLite y conteos de salidas verificados. No se ha comprobado en Windows aún ni reentrenado la red. La página HTML se verificó por HTTP, no visualmente en un navegador.
