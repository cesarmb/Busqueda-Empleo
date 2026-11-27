# OCC: resultado de la comprobación de T049 (2026-11-27)

- `listing-java-cdmx.html`: respuesta real (HTTP 200) de
  `https://www.occ.com.mx/empleos/de-java/en-ciudad-de-mexico/?tm=30` pedida **sin navegador**. Trae 26
  tarjetas `[id^="jobcard"]` en el HTML, sin ejecutar JavaScript. Se quitaron los `<script>`.
- `cloudflare-challenge.html`: reproducción mínima de la página de verificación de Cloudflare
  ("Just a moment...", HTTP 403) que OCC devolvió de forma intermitente a la misma petición.

Conclusión: OCC **no exige JavaScript** para listar vacantes, así que la excepción de navegador de
FR-024a no se activa (no se instala `playwright-core`; T050 no aplica). Cuando aparece la verificación de
Cloudflare, el adaptador devuelve `kind: "blocked"` sin reintentar ni intentar pasarla, y OCC se marca con
fallas en esa búsqueda.

## Exploración de actores de Apify para OCC (T104a, 2026-11-27)

Búsqueda en la tienda de Apify ("occ mundial"). Hay actores, pero con muy poco uso todavía:

| Actor | Usuarios | Calificación | Precio por vacante | Qué trae |
|---|---|---|---|---|
| unfenced-group/occ-com-mx-scraper | 75 | sin reseñas | US$0.00099 | Listado y detalle opcional, sueldo MXN, modalidad, fechas ISO |
| corvuslab/occ-mundial-jobs-scraper | 62 | 5.0 (1) | US$0.00099 + inicio | Detalle completo, sueldo MXN, modalidad, alertas |
| gio21/occmundial-jobs-scraper | 6 | sin reseñas | US$0.005 | Detalle completo |
| ambiotec/mexico-jobs-scraper | 4 | sin reseñas | US$0.003 | OCC + Computrabajo, solo tarjeta en OCC |

### Corrida de prueba (2026-11-27, con la cuenta de Apify del usuario y su permiso)

Entrada: "java" en Ciudad de México, máximo 25 vacantes por actor. Costo total ≈ US$0.05.

| | corvuslab/occ-mundial-jobs-scraper | unfenced-group/occ-com-mx-scraper |
|---|---|---|
| Resultado | 25 vacantes en 36 s | 25 vacantes en 179 s (más que el límite de 150 s por portal) |
| Vacantes | Las mismas 25, en el mismo orden | Las mismas 25, en el mismo orden |
| Sueldo | Texto y mínimo/máximo mensual separados | Solo el texto; mínimo y máximo vacíos |
| Modalidad | `Presencial`, `Híbrido`, `Home office` y `remote` | `Presencial`, `Hibrido` (sin acento), `Remoto` |
| Corridas exitosas en 30 días (Apify) | 527 de 541 (97 %) | 224 de 250 (90 %) |

Decisión: **se adopta `corvuslab/occ-mundial-jobs-scraper`** (`src/adapters/portals/occ-apify.ts`). OCC pasa a
requerir la conexión de Apify como LinkedIn e Indeed (migración 003); sin Apify conectado, el adaptador directo
queda como respaldo y se detiene ante la verificación de Cloudflare sin intentar pasarla.

- El actor no filtra por fecha ni por modalidad: la ventana de días la aplica el sitio y lo remoto se busca con
  una corrida aparte de "<tema> home office" en todo México.
- `apify-dataset.json`: 5 vacantes reales de la corrida (descripciones recortadas a 600 caracteres) y una
  inventada, "Mesero", para probar que se descarta lo que no es del tema.
