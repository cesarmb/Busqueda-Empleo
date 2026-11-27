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
