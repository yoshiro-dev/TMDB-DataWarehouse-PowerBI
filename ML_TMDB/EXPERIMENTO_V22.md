# ML_TMDB v2.2.0 — experimento inicial (no publicado como versión estable)

Conserva `model/`, `train.js` y el predictor original intactos. Este primer incremento agrega un entrenamiento experimental separado, no cambia la interfaz ni la versión del paquete.

Desde ML_TMDB, Node 22.13+:

```powershell
npm ci
node --test tests/extract.test.js tests/train-v22.test.js
node train-v22.js 60
```

Requiere la extracción v2.1 en `data/generated/financial_candidates.csv`. Cada ejecución guarda una carpeta nueva en `data/generated/experiments/v2.2-*` (ignorada por Git). No ejecutar el entrenamiento original para evitar sobrescribir sus pesos.

## Diseño
- Entrenamiento hasta 2018, validación 2019–2020, prueba 2021–2023. Reserva 2024–2026 sin inferencia ni entrenamiento.
- Entradas conservadoras: presupuesto, duración, fecha, idioma y géneros; no ingresos, ROI, votos, popularidad, web ni tagline. Las características siguen siendo retrospectivas y no garantizan disponibilidad real previa al estreno.
- Imputación, normalización y escala del objetivo ajustadas solo con entrenamiento.
- Dos MLP multirrama sobre las mismas entradas y particiones: referencia inspirada en la arquitectura antigua (no reproducción exacta de v2.0.1), candidata compacta. Semillas de inicialización y dropout, sin barajado por época; no se garantiza determinismo entre backends.
- Selección de pesos por pérdida de validación, calibración Platt y umbral por exactitud balanceada en validación. Métricas de prueba, matriz, Brier, log loss, regresión y desacuerdos; análisis de sensibilidad sin alertas en prueba.
- La comparación final contra v2.0.1 requiere auditar IDs y posibles solapamientos. No comparar directamente su accuracy aleatoria con la nueva temporal.
- Objetivo: ingresos mayores al presupuesto, no utilidad neta; cifras nominales, sin ajuste por moneda o inflación.

## Pendiente
Ejecutar pruebas y entrenamiento con el CSV real; revisar resultados y estabilidad entre semillas; agregar inferencia y selector al servidor y UI, advertencias, y pruebas de integración. No hay mejora demostrada ni modelo nuevo entrenado en este commit. La prueba no debe guiar ajustes repetidos: si se explora iterativamente, usar otro conjunto independiente para evaluación final.
