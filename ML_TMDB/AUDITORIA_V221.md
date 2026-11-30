# Auditoría e inferencia v2.2.1

- `/comparar`: selecciona los experimentos v2.2.0 y v2.2.1 completos. Los modelos de v2.2.1 utilizan sus pesos existentes, escalador y residuos de calibración; presentan ingresos medianos y probabilidad empírica. No se entrena desde la página.
- `/auditoria`: distribuciones de presupuesto, proporción de alertas, medianas, tasa de ingresos mayores al presupuesto y evaluación segmentada de los modelos v2.2.1 en 2019 y 2020. No se descartan alertas. Los segmentos pequeños y las métricas indefinidas están identificados.
- No se evalúan 2021–2023 ni 2024–2026. El diagnóstico 2019 usa residuos ajustados en 2020; el de 2020 usa la propia calibración. No es prueba externa.
- Requiere data/generated/financial_candidates.csv y los experimentos locales para la evaluación segmentada. Los pesos se conservan sin cambios.

```powershell
node --test tests/*.test.js
npm start
```

Pendiente: prueba de integración real, portabilidad, evaluación independiente con datos de ingresos maduros.