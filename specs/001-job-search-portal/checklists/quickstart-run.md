# Ejecución de quickstart.md (T131)

**Fecha**: 2026-11-27 · **Commit base**: fase final (Phase 10)

Este registro separa lo que ya se comprobó de lo que falta. El recorrido completo en local necesita
credenciales reales que todavía no están configuradas: una credencial OAuth de Google, un token de Apify y una
llave de IA (Claude, ChatGPT o Gemini). Por eso T131 sigue abierta.

Leyenda: **Automatizado** = lo cubre la suite (416 pruebas en verde) con dobles de Google, Apify e IA ·
**En vivo** = comprobado contra el servidor real o los portales reales · **Pendiente** = requiere
credenciales reales.

| # | Escenario | Estado | Evidencia |
|---|---|---|---|
| 1 | Acceso y menú | Automatizado · Pendiente con Google real | `access.test.ts`, `route-permissions.test.ts` (inicio de sesión por `/auth/google/*` con Google falso) |
| 2 | Correo no invitado | Automatizado · Pendiente con Google real | `auth.test.ts` |
| 3 | Alta con permisos | Automatizado | `admin-users.test.ts`, `route-permissions.test.ts` (usuario sin la sección → 403) |
| 4 | Selección de portales | Automatizado | `portals-routes.test.ts` |
| 5 | Búsqueda en segundo plano | Automatizado · En vivo parcial | `run-search.test.ts`, `queue.test.ts`; en vivo Computrabajo devolvió 63 vacantes de Java en CDMX y Michael Page respondió sin vacantes de Java |
| 6 | Portal que falla | Automatizado · En vivo | `run-search.test.ts`; en vivo OCC respondió con la verificación de Cloudflare y quedó como "bloqueado" sin detener a los demás |
| 7 | Límite de búsquedas | Automatizado | `search-routes.test.ts` |
| 8 | Excel | Automatizado | `export-routes.test.ts`, `xlsx.test.ts`; el archivo se abrió con `System.IO.Packaging` de .NET (no con Excel) |
| 9 | Google Sheets | Automatizado · Pendiente con Google real | `sheets.test.ts`, `sheets-auth.test.ts`, `export-routes.test.ts`, `connect-routes.test.ts` |
| 10 | Ranking con llave propia | Automatizado · Pendiente con llave real | `ranking.test.ts`, contratos de `claude`, `openai` y `gemini` |
| 11 | Ranking sin consentimiento | Automatizado | `ranking.test.ts` |
| 11a | Llave inválida o proveedor no permitido | Automatizado | `connect-routes.test.ts` |
| 11b | Cambio de proveedor | Automatizado | `connections-repo.test.ts`, `connect-routes.test.ts` |
| 12 | Baja lógica | Automatizado | `admin-users.test.ts` (la sesión abierta deja de servir), `route-permissions.test.ts` |
| 13 | Último administrador | Automatizado | `admin-users.test.ts` |
| 14 | Eliminación definitiva | Automatizado | `admin-erase.test.ts` |
| 15 | Panel de salud | Automatizado | `admin-portals.test.ts`, `portal-health.test.ts` |
| 16 | Cerrar sesión | Automatizado | `access.test.ts` |
| 17 | Indexación | Automatizado · En vivo | Servidor compilado: `/robots.txt` con `Disallow: /`, `/login` con `X-Robots-Tag: noindex, nofollow` |
| 18 | Tiempos | Automatizado (tiempo simulado) · Pendiente en vivo con los seis portales | `performance.test.ts`: 1 y 4 búsquedas de 6 portales, primeros resultados < 1 min y fin < 3 min; un portal colgado se corta a los 150 s |
| 19 | Excepción OCC | No aplica | Ningún portal abre navegador (FR-024a). Con Apify conectado OCC se lee con el actor `corvuslab/occ-mundial-jobs-scraper` (en vivo: 25 vacantes de Java en CDMX en 36 s); sin Apify, con `fetch` directo como respaldo |

## Validación de producción

| Punto | Estado | Evidencia |
|---|---|---|
| Solo HTTPS; HTTP redirige | En vivo (local) | Con `PUBLIC_BASE_URL` https: HTTP → 301 a https; con `X-Forwarded-Proto: https` responde 200 con HSTS |
| Textos de consentimiento revisados | Pendiente | Revisión humana de `src/web/views/consent-texts.ts` |
| Respaldo diario y restauración probada | En vivo (local) · Pendiente en el servidor | `backup.test.ts`; la herramienta `dist/src/tools/backup.js` respaldó y restauró una base real y rechazó una contraseña equivocada |
| Imagen de contenedor | En vivo (local) | La imagen se construyó (377 MB) y corrió en modo producción: HTTP → 301 a https, `/login` 200 con `X-Forwarded-Proto: https`, CSS y JS servidos, usuario `node`, base en el volumen `/data`, prueba de salud "healthy" y respaldo y restauración dentro del contenedor |
| Caddy y compose | En vivo (local) | `caddy validate` acepta `deploy/Caddyfile` con la imagen `caddy:2.10`; `docker compose config` acepta `deploy/compose.yaml`. Falta probarlos en el servidor con el dominio real |
