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

Estado: **sin adoptar**. Ninguno tiene historial suficiente para confiar en él como el de LinkedIn
(curious_coder) o el de Indeed (valig). Siguiente paso, con permiso del usuario porque cuesta crédito de su
cuenta: una corrida de prueba de `unfenced-group/occ-com-mx-scraper` y de `corvuslab/occ-mundial-jobs-scraper`
con "java" en Ciudad de México (≈ US$0.05 cada una) para comparar cantidad, calidad y bloqueos. Mientras
tanto OCC sigue con el adaptador directo.
