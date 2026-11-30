# ML_TMDB — predictor financiero

Aplicación Node.js + TensorFlow.js 4.22, con una red MLP de 24 entradas y dos salidas: recaudación estimada y puntuación de ingresos mayores al presupuesto. No estima utilidad neta. Los importes se conservan como aparecen en TMDB (moneda e inflación no verificadas).

## Ejecutar (Windows)

Requiere Node.js LTS (18 o superior). Desde esta carpeta:

```powershell
npm ci
npm run check
npm run evaluate
npm start
```

Abre http://localhost:3000. Ctrl+C detiene el servidor. El entrenamiento no es necesario: el paquete incluye los pesos originales. `npm run train` reentrena y sustituye los archivos de `model/`; respáldalos antes. No se requiere PostgreSQL ni Power BI para inferencia.

## Archivos

- `app.js`: servidor HTTP local, API y predicción.
- `dataset.js`: extracción de 24 características y validación.
- `train.js`: entrenamiento original (60 épocas, Adam, Huber y clasificación binaria).
- `evaluate.js`: reproduce la prueba original sin reentrenar; incluye referencia mayoritaria y errores monetarios.
- `data/peliculas.csv`: única fuente de entrenamiento original, 11,295 filas antes de los filtros propios de ML.
- `model/`: pesos, topología, normalización y métricas guardadas.
- `public/index.html`: interfaz, escenarios, búsqueda y comparables.
- `package-lock.json`: versiones reproducibles; no se distribuye `node_modules`.
- `AUDITORIA.md`: resultados y limitaciones.

## Procedencia

Fuente TMDB: https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies

Paquete reorganizado a partir de la entrega local MachineLearning.rar. Se preservó el CSV original, el código de extracción y entrenamiento, y los pesos originales. El proyecto BI se mantiene separado. No se efectuó un nuevo entrenamiento.
