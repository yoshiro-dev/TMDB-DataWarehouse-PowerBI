# v2.2.1 — optimización de desarrollo

No reemplaza v2.2.0 ni la interfaz /comparar. Los modelos nuevos usan una sola salida: logaritmo de ingresos/presupuesto, con pérdida Huber. Se estima una distribución de resultados usando residuos de 2020; su mediana produce ingresos estimados y la fracción que supera cero produce una probabilidad empírica. Supone que los residuos son transferibles al escenario; no garantiza calibración ni coherencia exacta ante empates, ni utilidad neta. No es una predicción del ingreso medio aritmético.

- Entrenamiento hasta 2018, barajado reproducible antes de formar lotes.
- 2019: parada temprana; 2020: calibración de residuos y diagnóstico de desarrollo.
- No se calculan métricas de 2021–2023 (ya inspeccionadas en v2.2.0) ni de reserva 2024–2026.
- Referencias: prevalencia de entrenamiento, razón constante, regresión lineal regularizada y MLP 32–16.
- Comparación de desarrollo: clasificación, Brier, F1, errores de ingresos, R² y discrepancias. Las métricas de 2019 se calculan usando residuos de 2020, por lo que son retrospectivas; las de 2020 son internas. No se deben presentar como prueba independiente.
- La cohorte completa se conserva; se reportan alertas, prevalencia y medianas. La sensibilidad por alertas y evaluación futura independiente quedan pendientes.
- Modelos, residuos y métricas se guardan en data/generated/experiments-v221/; no se publican los pesos ni se reentrena el predictor original.

Desde ML_TMDB:

```powershell
node --test tests/*.test.js
node train-v221.js 60 2026
```

No ejecutar train.js original. Primero revisar resultados de desarrollo; repetir con otra semilla para estabilidad si procede. La integración de estos nuevos modelos en el comparador queda pendiente hasta validar su entrenamiento.
