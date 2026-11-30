# ML_TMDB v2.3.0-preview — laboratorio

Abrir /lab desde npm start. Explora los modelos guardados y sus topologías, parámetros, curvas por época y matrices de confusión. No inventa el historial del original. Las métricas tienen sus periodos originales y no constituyen una comparación externa homogénea.

La demostración histórica busca películas de 2021–2023 (periodo ya inspeccionado) y ejecuta los dos modelos v2.2.1 con sus datos retrospectivos. Compara con los ingresos registrados; no mide generalización independiente ni abre la reserva. El tiempo incluye lectura de pesos e inferencia.

En desarrollo, el formulario lanza un único proceso Node hijo de entrenamiento v2.2.1 con épocas, semilla, learning rate, batch size y paciencia configurables; crea nuevos experimentos en data/generated. El valor predeterminado conserva los hiperparámetros anteriores. No cambia los pesos existentes. No se permite entrenar en la copia portable para evitar invalidar el manifiesto. No se añade entrenamiento en GPU ni se pretende ofrecer determinismo entre equipos.

```powershell
node --test tests/*.test.js
npm start
``

Para exportar después de comprobar las páginas, usa una carpeta nueva (conserva la copia anterior):

```powershell
node export-portable.js "C:\Software Proyectos\ML_TMDB_Portable_v23" v2.2-LvKP6r v2.2.1-rgBhtO
```

Ejecuta Verificar_Instalacion.bat y luego Iniciar_TMDB.bat. Pendiente: prueba real en escritorio y ThinkPad, evaluación independiente y revisión visual. El paquete npm mantiene su versión histórica mientras la rama es experimental.
