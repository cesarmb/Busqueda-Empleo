# Contract: rutas HTTP del sitio

Todas las rutas, salvo las marcadas "pública", exigen sesión válida y la sección indicada (FR-001 a
FR-003). Sin sesión → 302 a `/login`. Sin la sección → 403 con página "Sin acceso". Toda petición que
cambia datos (POST) exige el token CSRF de la sesión; si falta o no coincide → 403.

Respuestas HTML para pantallas; JSON (`application/json`) solo donde se indica. Errores JSON con forma
`{ "error": { "code": string, "message": string } }`, mensajes en español y sin detalles técnicos.

## Acceso

| Método | Ruta | Sección | Descripción |
|---|---|---|---|
| GET | `/login` | pública | Pantalla con el botón "Iniciar sesión con Google" |
| GET | `/auth/google/start` | pública | Crea `state` + PKCE y redirige a Google con `openid email profile` |
| GET | `/auth/google/callback` | pública | Verifica `state` e ID token; si el correo está activo, crea sesión y va a `/`; si no, vuelve a `/login?e=denied` con mensaje genérico (FR-007) |
| POST | `/logout` | cualquiera | Invalida la sesión y redirige a `/login` (FR-005) |
| GET | `/robots.txt` | pública | `Disallow: /` (FR-008b) |

## Usuario

| Método | Ruta | Sección | Descripción |
|---|---|---|---|
| GET | `/` | home | Bienvenida con el nombre (FR-008) |
| GET | `/search` | search | Filtros, búsquedas en curso, historial de 30 días y CV/consentimiento |
| POST | `/search` | search | Crea una búsqueda (`filters`); 409 si ya hay 2 en curso (FR-016d); 422 si no hay portales seleccionados (Historia 1, escenario 5) |
| GET | `/search/:id` | search | Resultados de una búsqueda propia; 404 si es de otro usuario (FR-016e) |
| GET | `/search/:id/progress` | search | JSON: `{ status, portals: [{ id, state, count, error?, finishedAt? }], rankingStatus, results, ranking: { scored, startedAt } }` |
| POST | `/search/:id/cancel` | search | Cancela si está `queued` o `running` |
| POST | `/search/:id/rerank` | search | Recalcula el ranking si falló y hay consentimiento vigente |
| GET | `/search/:id/export.xlsx` | search | Descarga XLSX (FR-018); 409 si no hay resultados |
| POST | `/search/:id/export/sheets` | search | Crea hoja nueva y responde con su enlace (FR-019); 412 si Google Sheets no está conectado |
| POST | `/cv` | search | Sube el CV (PDF ≤ 5 MB); 413 si es mayor, 415 si no es PDF |
| POST | `/cv/delete` | search | Borra el CV |
| POST | `/cv/consent` | search | Otorga el consentimiento para un `provider` (guarda la versión del texto mostrado) (FR-017d1) |
| POST | `/cv/consent/revoke` | search | Retira el consentimiento de un `provider` (FR-017f) |
| GET | `/portals` | portals | Lista de portales activos con casilla, conexión requerida y estado "con fallas" |
| POST | `/portals/selection` | portals | Guarda la selección (`portalIds[]`) (FR-023) |
| GET | `/connect` | connect | Herramientas: Google Sheets, Apify, Claude, ChatGPT, Gemini y OpenRouter, con estado, últimos 4 caracteres de la llave y botón |
| GET | `/connect/google/start` | connect | OAuth con alcance `drive.file` (R9) |
| GET | `/connect/google/callback` | connect | Guarda el token cifrado; si se canceló, muestra el motivo |
| POST | `/connect/apify` | connect | Recibe el token de Apify, lo valida con Apify y lo guarda cifrado |
| POST | `/connect/ai/openrouter/model` | connect | 004: cambia solo el modelo de OpenRouter tras revisarlo sin costo; 409 sin conexión (specs/004-openrouter-provider/contracts/http-routes.md) |
| POST | `/connect/ai/:provider` | connect | `provider` ∈ `anthropic`, `openai`, `gemini`, `openrouter` (con `model`); recibe la llave, la valida con el proveedor y la guarda cifrada; 422 si el proveedor no está permitido o la llave no es válida |
| POST | `/connect/ai/preferred` | connect | Elige el proveedor de IA para el ranking entre los conectados (FR-017e1) |
| POST | `/connect/:tool/disconnect` | connect | Revoca (si se puede) y borra la conexión |

## Administración

| Método | Ruta | Sección | Descripción |
|---|---|---|---|
| GET | `/admin/portals` | admin_portals | Catálogo con activo/inactivo y panel de salud de 7 días (FR-030a) |
| POST | `/admin/portals/:id/toggle` | admin_portals | Activa o desactiva un portal del catálogo cerrado |
| GET | `/admin/users` | admin_users | Lista con rol, estado y secciones |
| POST | `/admin/users` | admin_users | Alta (`email`, `name`, `role`); 409 si el correo existe (FR-031) |
| POST | `/admin/users/:id/sections` | admin_users | Cambia secciones dentro del máximo del rol; 422 si se pide una fuera del máximo (FR-032a) |
| POST | `/admin/users/:id/role` | admin_users | Cambia el rol y ajusta secciones (FR-032b); 422 si deja sin administradores (FR-034) |
| POST | `/admin/users/:id/deactivate` | admin_users | Baja lógica; 422 si es el último administrador |
| POST | `/admin/users/:id/reactivate` | admin_users | Reactiva; 422 si está `erased` (FR-033c) |
| GET | `/admin/users/:id/erase` | admin_users | Confirmación de la eliminación definitiva: qué se borra y que no se puede deshacer (FR-033b) |
| POST | `/admin/users/:id/erase` | admin_users | Eliminación definitiva; exige el campo `confirm` = correo del usuario (FR-033b) |

## Cabeceras en todas las respuestas

`Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'`,
`X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Robots-Tag: noindex, nofollow`,
`Cache-Control: no-store` en páginas con datos. Cookie de sesión: `HttpOnly; Secure; SameSite=Lax; Path=/`.
