# v2.2.2 — paquete portable Windows x64 (previsualización)

En el escritorio, detén el servidor y cualquier extracción o entrenamiento. Conserva el proyecto original. Requiere Node.js x64 con SQLite integrado, dependencias ya instaladas y los dos experimentos completos.

Desde ML_TMDB:

```powershell
node --test tests/*.test.js
node export-portable.js "C:\Software Proyectos\ML_TMDB_Portable" v2.2-LvKP6r v2.2.1-rgBhtO
```

El destino debe ser nuevo, fuera del repositorio, con la carpeta padre existente y espacio libre suficiente. La copia incluye código, Node.exe, node_modules, modelo original, los dos experimentos seleccionados (cuatro modelos), catálogo SQLite, auditoría, CSV financieros derivados y manifiesto SHA-256. No incluye el CSV original de 700 MB, Git ni el proyecto BI. El manifiesto detecta corrupción accidental, no certifica autenticidad frente a modificaciones maliciosas. No se publican datos ni pesos en GitHub.

Copia la carpeta completa a la ThinkPad (por ejemplo mediante SSD USB). No es necesario instalar Node.js ni ejecutar npm ci, siempre que el sistema Windows x64 sea compatible con el ejecutable incluido. Ejecuta Verificar_Instalacion.bat con el puerto 3000 libre: comprueba integridad, huella de cohorte, catálogo, inferencia de cinco modelos, auditoría y las páginas HTTP. Luego ejecuta Iniciar_TMDB.bat y abre http://localhost:3000. Ctrl+C detiene el servidor. La verificación puede tardar por la base de datos y dependencias. No vuelvas a entrenar desde el paquete de exposición.

El paquete es para uso local del equipo: verifica derechos de distribución de datos y dependencias antes de compartirlo públicamente. Las métricas experimentales no cambian y v2.2.1 no tiene prueba independiente. Pendiente comprobar exportación y ejecución en ambos equipos reales. No se altera la versión del paquete npm hasta cerrar el incremento.
