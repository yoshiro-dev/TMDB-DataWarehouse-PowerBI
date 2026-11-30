# Auditoría de ML_TMDB 2.0.1

## Organización y pruebas

Se eliminaron del paquete dos copias redundantes de CSV y la dependencia descargada `node_modules/`. Se unificó la raíz de npm. Se actualizaron el servidor para escuchar solamente en 127.0.0.1, el análisis de URL, validación básica de entradas y escape de textos de la interfaz. Los comentarios de factores son reglas orientativas, no explicaciones causales ni atribuciones del modelo.

Pruebas en Node.js 22.16 con TensorFlow.js 4.22 del archivo original: sintaxis, carga de datos, carga del modelo, endpoints de resumen/métricas/búsqueda, inferencia válida y rechazo de indicador booleano inválido. Se reprodujeron las métricas originales sobre las 1,750 filas de prueba; no se reentrenó. No se verificó una instalación limpia en Windows ni se ejecutó el entrenamiento de nuevo.

## Datos

11,295 registros de origen; 8,748 válidos según los filtros del código; 2,547 excluidos. De los válidos, 8,666 coinciden por ID con TMDB_financial_sin_alertas.csv de la auditoría ETL, y 82 no. Esto no implica que sean fraudulentos. El CSV y modelo actuales no equivalen al subconjunto de 9,808 sin alertas.

Filtro actual: presupuesto e ingresos >=10,000; duración 40–320 min; año 1914–2035; votos >=10 cuando es numérico. La muestra efectiva abarca 1915–2023. Las condiciones reducen la representatividad, especialmente al filtrar por ingresos y votos posteriores al estreno.

## Evaluación reproducida (partición aleatoria original, semilla 2026)

| Métrica | Resultado |
|---|---:|
| Registros asignados al bloque de entrenamiento (incluye validación interna) | 6,998 |
| Prueba | 1,750 |
| Accuracy | 71.14% |
| F1 clase positiva | 80.55% |
| Recall positivo | 86.80% |
| Especificidad | 36.51% |
| Accuracy balanceada | 61.66% |
| Baseline siempre positivo: accuracy | 68.86% |
| Baseline siempre positivo: F1 | 81.56% |
| RMSE log1p | 1.4972 |
| MAE log1p | 1.1297 |
| MAE en unidades monetarias | 49,581,549 |
| RMSE en unidades monetarias | 118,352,312 |
| R² en unidades monetarias | 0.3390 |

Matriz de confusión: TP=1046, TN=199, FP=346, FN=159. El F1 no supera al baseline siempre positivo, aunque accuracy sí. La probabilidad no está calibrada. El modelo no puede considerarse asesoría de inversión. El entrenamiento original calcula la normalización con el bloque de 80% completo antes de separar la validación interna; la prueba del 20% permanece fuera de la normalización. La división aleatoria no mide generalización a películas futuras.

## Próxima versión

1. Generar dataset financiero desde ETL/SQL con trazabilidad, conservar casos con ingresos bajos conocidos y no imputar como cero ingresos desconocidos.
2. Comparar los 8,748 actuales con los conjuntos elegibles sin alertas y todos los registros con presupuesto e ingresos conocidos; documentar exclusiones.
3. Separar cronológicamente entrenamiento, validación y prueba; ajustar normalización solo en entrenamiento. Comparar regresión lineal múltiple (baseline) y MLP; evaluar calibración y errores en moneda, no solo en log.
4. Verificar disponibilidad previa al estreno de variables como web, tagline y productoras; evitar fuga de información. No usar ingresos, ROI ni diferencia bruta como entradas para predecir ingresos.
5. Conectar al DW para extracción versionada y exploración, no introducir automáticamente los 1.54 millones de filas sin etiquetas en el aprendizaje supervisado.
