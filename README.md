# TMDB · Data Warehouse, Power BI y Machine Learning

Proyecto de la Universidad Tecnológica de Tecámac. Integra un catálogo de **1,537,338 películas** de TMDB, un Data Warehouse en PostgreSQL, **56 visualizadores en Power BI** y un predictor financiero con Node.js y TensorFlow.js.

## Entrega final

| Componente | Resultado | Dónde abrirlo |
| --- | --- | --- |
| ETL y base relacional | Limpieza, recuperación, auditoría financiera y carga en PostgreSQL con Pentaho Data Integration. La base relacional es `tmdb_db`. | [Flujo de datos](#flujo-de-datos) |
| Data Warehouse | `tmdb_dw` reúne 7 dimensiones, 5 tablas puente y una tabla de hechos con una fila por película. Se exportaron 13 archivos Parquet. | [Archivos Parquet](https://github.com/yoshiro-dev/TMDB-DataWarehouse-PowerBI/tree/integration/powerbi/parquet) |
| Power BI | **57 páginas** en el informe: un índice y 56 páginas analíticas terminadas. | [Rama de integración](https://github.com/yoshiro-dev/TMDB-DataWarehouse-PowerBI/tree/integration/powerbi) · [commit de la entrega](https://github.com/yoshiro-dev/TMDB-DataWarehouse-PowerBI/commit/c06b3e859676433c7e230367b41e3ddfab102702) |
| Machine Learning | Aplicación web local para estimar recaudación y clasificar si los ingresos superarán el presupuesto, con consulta de películas comparables. | [Predictor v2.0.1](https://github.com/yoshiro-dev/TMDB-DataWarehouse-PowerBI/tree/be955cf93c0f90770a2066b945355cb24341f928/ML_TMDB) |

La rama `main` sirve como punto de entrada a la documentación. Para abrir la entrega final usa la rama de integración de Power BI y el commit indicado para Machine Learning.

## Flujo de datos

1. Pentaho limpia y recupera registros del CSV de TMDB, revisa los importes y normaliza el catálogo.
2. PostgreSQL almacena el catálogo relacional en `tmdb_db` y lo transforma al modelo dimensional `tmdb_dw`.
3. Power BI Desktop carga los 13 Parquet del Data Warehouse para explorar el catálogo con medidas DAX y filtros.
4. El predictor usa su propio CSV financiero, `ML_TMDB/data/peliculas.csv`. De las **11,295 filas de origen**, el código conserva **8,748** para entrenamiento y evaluación.

Fuente original de datos. [TMDB Movies Dataset en Kaggle](https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies)

## Abrir el informe de Power BI en Windows

Instala Git y Power BI Desktop. Cierra Power BI y ejecuta en PowerShell.

~~~powershell
git clone --branch integration/powerbi https://github.com/yoshiro-dev/TMDB-DataWarehouse-PowerBI.git
cd TMDB-DataWarehouse-PowerBI
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Configurar_Parquet.ps1 -RutaParquet .\parquet
~~~

El configurador prepara la ruta local y abre `TMDB.pbip`. En Power BI Desktop, pulsa **Inicio → Actualizar**. Si tu versión lo requiere, habilita los formatos PBIP y PBIR.

Si ya tienes un clon, cierra Power BI, restaura la ruta local de Parquet si la habías configurado y guarda tus cambios antes de cambiar de rama.

~~~powershell
git fetch origin
git switch integration/powerbi
git pull --ff-only origin integration/powerbi
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Configurar_Parquet.ps1 -RutaParquet .\parquet
~~~

### Visualizadores

| Integrante | Páginas | Cantidad |
| --- | --- | ---: |
| Yoshiro | 01–12 | 12 |
| Marco | 13–23 | 11 |
| Paco | 24–34 | 11 |
| Filip | 35–45 | 11 |
| Gabo | 46–56 | 11 |
| **Total** | **01–56** | **56** |

El alcance académico se calculó con 7 dimensiones × 8 campos de medida. El informe permite explorar recaudación, presupuesto, diferencia bruta, ROI aproximado, calificaciones y popularidad, entre otros indicadores. Los filtros de fecha agrupan películas por su estreno. Cuando una película pertenece a varios géneros, países u otros grupos, sus subtotales pueden solaparse. Los importes ausentes se conservan como valores nulos.

## Ejecutar el predictor financiero v2.0.1

Desde la raíz del clon, usa un directorio de trabajo separado para conservar tu proyecto de Power BI. Requiere Node.js 18 o superior. La evaluación se reprodujo con Node.js 22.16 y TensorFlow.js 4.22.

~~~powershell
git fetch origin feature/machine-learning
git worktree add --detach ..\TMDB-ML-v2.0.1 be955cf93c0f90770a2066b945355cb24341f928
cd ..\TMDB-ML-v2.0.1\ML_TMDB
npm ci
npm run check
npm run evaluate
npm start
~~~

Abre [http://localhost:3000](http://localhost:3000). El paquete incluye el modelo entrenado, su configuración de normalización y los pesos. Puedes hacer predicciones sin reentrenar ni iniciar PostgreSQL o Power BI.

La red recibe **24 variables** y tiene **194 neuronas densas**. Sus dos capas compartidas tienen 96 y 48 neuronas. Cada rama tiene 24 neuronas ocultas y una de salida. La salida lineal estima recaudación y la sigmoide puntúa si los ingresos superarán el presupuesto. La puntuación carece de calibración probabilística y el criterio financiero se basa en la diferencia bruta entre recaudación y presupuesto.

En **1,750 películas de prueba**, el predictor obtuvo **71.14 % de exactitud**, **61.66 % de exactitud balanceada** y **80.55 % de F1** para la clase positiva. La referencia que siempre predice la clase positiva obtuvo 68.86 % de exactitud y 81.56 % de F1. La partición fue aleatoria. [Auditoría del predictor](https://github.com/yoshiro-dev/TMDB-DataWarehouse-PowerBI/blob/be955cf93c0f90770a2066b945355cb24341f928/ML_TMDB/AUDITORIA.md)

## Configuración personalizada de Parquet

Si usas una copia de los Parquet en OneDrive, sincroniza la carpeta compartida del Equipo Huitlacoche y marca `parquet` como «Mantener siempre en este dispositivo». Mantén un clon de Git por integrante.

La estructura recomendada no depende del nombre del usuario de Windows:

    salida_tmdb/
      parquet/                   # los 13 archivos .parquet
      TMDB-DataWarehouse-PowerBI/
        Configurar_Parquet.ps1
        TMDB.pbip
        TMDB.SemanticModel/

Si el clon no tiene una carpeta hermana `..\parquet`, el script también admite los Parquet incluidos en `parquet/` dentro del clon. Para abrir el proyecto:

1. Cierra Power BI Desktop.
2. Abre PowerShell en la raíz de tu clon.
3. Ejecuta:

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Configurar_Parquet.ps1
~~~

El script resuelve la carpeta de datos respecto a su propia ubicación, comprueba los 13 nombres, abre cada archivo y valida las firmas Parquet `PAR1`. Luego modifica únicamente el parámetro `RutaParquet` de `model.bim` y abre `TMDB.pbip`.

Si los datos están en otra carpeta, indícala una sola vez. La ruta queda recordada en `.tmdb-local/RutaParquet.txt`, que Git ignora:

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Configurar_Parquet.ps1 -RutaParquet "D:\Datos\TMDB\parquet"
~~~

Usa `-NoAbrir` para configurar sin iniciar Power BI. En Desktop, pulsa **Actualizar** y verifica las 13 tablas. Power Query necesita una ruta absoluta para `File.Contents`; por eso el script convierte la referencia local `..\parquet` en la ruta absoluta de cada computadora.

### Antes de publicar cambios

Power BI guarda el valor local del parámetro dentro de `model.bim`. Cuando termines de trabajar:

1. Cierra Power BI Desktop.
2. Restaura solo `RutaParquet` al marcador neutro:

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Configurar_Parquet.ps1 -Restaurar
~~~

3. Comprueba que no quede una ruta personal y revisa el diff:

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Configurar_Parquet.ps1 -VerificarRepositorio
git status
git diff
~~~

El modo `-Restaurar` conserva las demás ediciones del modelo. Ejecuta `-VerificarRepositorio` antes de hacer el commit para comprobar que `RutaParquet` usa el marcador neutro.
