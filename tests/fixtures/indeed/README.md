# Fixtures de Indeed (vía Apify)

## Actor elegido (pendiente 2 de research.md, 2026-11-27)

`valig/indeed-jobs-scraper` (https://apify.com/valig/indeed-jobs-scraper), elegido entre los de la tienda de
Apify ordenados por popularidad:

| Actor | Usuarios | Calificación | Precio por vacante | Notas |
|---|---|---|---|---|
| **valig/indeed-jobs-scraper** | 43,726 | 4.73 (18) | US$0.0001 | Verificado; entrada simple con `country: "mx"` |
| borderline/indeed-scraper | 30,076 | 4.63 (37) | US$0.005 | 50 veces más caro |
| curious_coder/indeed-scraper | 5,595 | 4.85 (49) | US$0.0001 | Mismo autor que el de LinkedIn; menos uso |

Entrada (esquema del build 0.0.18): `country` ("mx"), `title` (palabras clave), `location` (ciudad o
"remote"), `limit` (1–1000), `datePosted` ("" | "1" | "3" | "7" | "14" días).

Salida usada: `title`, `employer.name`, `url` (página de Indeed), `location.city`, `attributes` (modalidad),
`baseSalary` (`min`, `max`, `unitOfWork`, `currencyCode`), `datePublished`, `description.text`.

## Archivos

`dataset.json` se armó con la forma del ejemplo de salida del README del actor, con valores de México
inventados, sin datos personales. No se grabó en vivo porque el sitio no tiene una herramienta para ejecutar
ese actor con un token propio; conviene reemplazarlo por un dataset real cuando un usuario conecte Apify.
