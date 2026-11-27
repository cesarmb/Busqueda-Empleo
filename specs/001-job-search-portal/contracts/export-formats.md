# Contract: formatos de exportación

Excel y Google Sheets llevan exactamente las mismas columnas, orden y filas que la búsqueda completa, no
solo la página visible (FR-018, FR-019, SC-003).

## Columnas

Sin ranking, en este orden:

`Puesto, Empresa, Link, Modalidad, Ubicación, Sueldo, Publicada (aprox.), Tema, Idioma, Portal`

Con ranking, en este orden:

`Ranking, Puesto, Empresa, Link, Modalidad, Ubicación, Sueldo, Publicada (aprox.), Tema, Idioma, Portal, Puntaje (0-100), Por qué`

## Reglas de valores

| Columna | Valor |
|---|---|
| Ranking | Entero desde 1, en el orden de la tabla |
| Link | URL absoluta https |
| Sueldo | Texto del portal o "Sueldo no publicado" |
| Publicada (aprox.) | AAAA-MM-DD o "Hace ~N semanas" |
| Idioma | Una de las etiquetas fijas de FR-014 |
| Portal | Portales de origen separados por " / " (por ejemplo "OCC / LinkedIn") |
| Puntaje (0-100) | Número entero |
| Por qué | Texto; termina con "Puntaje con descripción leída" o "Puntaje solo con tarjeta" |

## Orden de filas

Sin ranking: de más reciente a más antigua (fechas aproximadas después de las exactas del mismo rango).
Con ranking: por puntaje descendente; empates por fecha más reciente.

## Excel (.xlsx)

- Un libro con una hoja llamada "Resultados"; primera fila de encabezados en negrita.
- Texto como cadenas en línea; Ranking y Puntaje como números.
- Nombre del archivo: `vacantes-{temas}-{AAAA-MM-DD}.xlsx` (temas en minúsculas con guiones, sin acentos).
- Comas, comillas, saltos de línea y caracteres especiales se conservan tal cual (caso límite del spec).

## Google Sheets

- Hoja nueva por cada exportación; nunca se modifica una anterior (FR-020).
- Título: `{temas} - {AAAA-MM-DD HH:mm}` en hora de México.
- Mismas columnas y valores que el Excel; los números se escriben como números.
