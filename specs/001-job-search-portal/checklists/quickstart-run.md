# Ejecución de quickstart.md (T131)

**Fecha**: 2026-11-27 · **Dónde**: sitio local (`npm run dev`, `http://localhost:3000`) con credenciales reales:
cliente OAuth de Google en el proyecto "Project Job Search" (modo de prueba), Google Sheets, token de Apify y
llave de Claude de la persona administradora, y una segunda cuenta de Google para los escenarios de usuario.

Leyenda: **En vivo** = comprobado en el sitio real con los servicios reales · **Automatizado** = lo cubre la
suite (439 pruebas en verde) · **Pendiente** = falta comprobarlo en vivo, con el motivo.

| # | Escenario | Estado | Evidencia |
|---|---|---|---|
| 1 | Acceso y menú | En vivo ✅ | Entrada con Google; bienvenida y las 6 secciones más Cerrar sesión |
| 2 | Correo no invitado | En vivo ✅ | La segunda cuenta, sin alta, recibe el mensaje genérico; no se crea ninguna cuenta |
| 3 | Alta con permisos | En vivo ✅ | Alta con rol Usuario y solo Home y Buscar; desde otro navegador ve solo esas secciones y `/portals` responde "Sin acceso" |
| 4 | Selección de portales | En vivo ✅ | Solo Michael Page y Computrabajo; se conserva tras cerrar sesión y volver a entrar |
| 5 | Búsqueda en segundo plano | En vivo ✅ | Siguió sin nadie en su página; 27 vacantes, sin repetidos y dentro de 30 días. Michael Page respondió sin vacantes de Java en CDMX |
| 6 | Portal que falla | En vivo ✅ | LinkedIn sin Apify: "Falta la conexión…"; "Terminada con fallas" con los resultados de los demás |
| 7 | Límite de búsquedas | En vivo ✅ | La tercera responde 409 y nombra las 2 en curso |
| 8 | Excel | En vivo ✅ | El XLSX tiene las mismas 27 filas, columnas y orden que la tabla |
| 9 | Google Sheets | En vivo ✅ | Dos exportaciones crean dos hojas distintas, "java - 2026-11-27 16:10", pestaña "Resultados", 27 filas iguales a la tabla |
| 10 | Ranking con llave propia | En vivo ✅ | Con CV, consentimiento y la llave de Claude: columnas Ranking, Puntaje y Por qué; 17 vacantes con ranking 1 a 17 en orden y puntajes de 80 a 2; razones específicas del CV con su nota de fuente; la llave solo se ve con sus últimos 4 caracteres. Antes de recargar saldo, el sitio informó "no tiene saldo o cuota disponible" |
| 11 | Ranking sin consentimiento | En vivo ✅ | Con CV y Claude conectado pero sin consentimiento, la búsqueda queda sin ranking y sin proveedor: no se llamó a Claude |
| 11a | Llave inválida o proveedor no permitido | En vivo ✅ | OpenAI rechazó una llave falsa (422, nada guardado); un proveedor fuera de los tres responde 422 |
| 11b | Cambio de proveedor | Automatizado · Pendiente | Solo hay un proveedor conectado (Claude) |
| 12 | Baja lógica | En vivo ✅ | La sesión abierta de la cuenta de prueba se cerró (0 sesiones) y su siguiente clic la llevó a iniciar sesión |
| 13 | Último administrador | En vivo ✅ | Dar de baja al único administrador responde 422 con la explicación |
| 14 | Eliminación definitiva | En vivo ✅ | Un correo equivocado no borra nada; con el correcto no queda CV, búsquedas, selección, conexiones, sesiones ni secciones, el correo queda como hash, la auditoría se conserva y reactivar responde 422 |
| 15 | Panel de salud | En vivo parcial · Automatizado | El panel muestra conteos de 7 días, última correcta y último error con fecha en hora de México, sin datos personales. LinkedIn tuvo 3 fallas seguidas reales, pero una corrida buena las borró antes de ver la marca "con fallas" en pantalla |
| 16 | Cerrar sesión | En vivo ✅ | Después, `/search` lleva a `/login` |
| 17 | Indexación | En vivo ✅ | `/robots.txt` con `Disallow: /` y `X-Robots-Tag: noindex, nofollow` |
| 18 | Tiempos | En vivo ✅ (1 búsqueda) · Automatizado (4 a la vez) | Seis portales, "java", 30 días, híbrido y remoto, CDMX: primeros resultados a los ~8 s y terminada en menos de 54 s con los seis en "listo" (156 vacantes). Cuatro búsquedas a la vez de personas distintas necesitaría 4 cuentas de Google; lo cubre `performance.test.ts` |
| 19 | Excepción OCC | No aplica | Ningún portal abre navegador. OCC se leyó con el actor de Apify (51 vacantes en la búsqueda de 6 portales) |

## Hallazgos del recorrido y su corrección

| Hallazgo | Corrección |
|---|---|
| La tabla solo aparecía al terminar todos los portales (SC-002 pedía primeros resultados antes de 1 min) | La página carga los primeros resultados en cuanto se guardan y luego ofrece "Mostrar N resultados nuevos" (`c04db25`) |
| LinkedIn pasaba de 150 s: sus dos corridas de Apify iban en serie (~80 s cada una) | Las corridas de OCC, LinkedIn e Indeed van a la vez (`f5c5a39`) |
| Con todas las corridas a la vez, Apify no dejaba arrancar una por el límite de la cuenta ("Apify no respondió") | El cliente espera 5 s y reintenta el arranque ante 402/429 (`f5c5a39`) |
| Sin saldo en Anthropic el sitio decía "Claude no respondió" (Anthropic responde 400, no 402) | Se reconoce el 400 de saldo insuficiente y el detalle técnico queda en el registro sin la llave (`f5c5a39`) |
| El historial y la lista de hojas exportadas mostraban la hora UTC | Hora de México (`f5c5a39`) |
| La falta de conexión del usuario contaba como falla del portal en el panel de salud | No se registra como falla del portal |
| Textos de Apify sin OCC | Corregidos |
| Claude rechazaba el esquema de salida: no acepta `minimum`/`maximum` en enteros (400) | Claude usa el esquema portátil; el rango 0-100 lo sigue exigiendo la validación |
| En empates de puntaje y fecha la tabla mostraba el ranking 16 antes que el 15 | Con ranking, la tabla y el Excel ordenan por el número de ranking |
| Una salida de Claude se rechazó como inválida sin dejar el motivo | El registro guarda el motivo (corte del modelo o validación); al recalcular salió bien |
| En pantallas angostas los botones de acción de Administrar usuarios quedan fuera de la vista hasta desplazar la tabla | Pendiente de mejorar |

## Validación de producción

| Punto | Estado | Evidencia |
|---|---|---|
| Solo HTTPS; HTTP redirige | En vivo (local) | Con `PUBLIC_BASE_URL` https: HTTP → 301 a https; con `X-Forwarded-Proto: https` responde 200 con HSTS |
| Textos de consentimiento revisados | Pendiente | Revisión humana de `src/web/views/consent-texts.ts` |
| Respaldo diario y restauración probada | En vivo (local) · Pendiente en el servidor | `backup.test.ts`; la herramienta respaldó y restauró una base real, también dentro del contenedor |
| Imagen de contenedor | En vivo (local) | Construida (377 MB) y probada en modo producción: usuario `node`, base en `/data`, salud "healthy" |
| Caddy y compose | En vivo (local) | `caddy validate` acepta `deploy/Caddyfile` con `caddy:2.10`; `docker compose config` acepta `deploy/compose.yaml`. Falta el servidor con dominio real |
