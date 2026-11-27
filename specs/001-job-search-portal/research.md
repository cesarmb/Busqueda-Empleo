# Research: Portal web de búsqueda de empleo multiportal

**Feature**: 001-job-search-portal | **Date**: 2026-11-26 | **Plan**: [plan.md](./plan.md)

Cada decisión respeta la constitución v1.0.0: TDD, TypeScript estricto, cero frameworks pesados, código
limpio y simplicidad. Las dependencias de producción se justifican una por una (principio III).

## R1. Entorno de ejecución y lenguaje

- **Decision**: Node.js LTS (24.x o superior) con TypeScript 5.x en modo `strict`, módulos ES nativos.
  `tsc --noEmit` verifica tipos; para ejecutar se compila con `tsc` a `dist/` (sin empaquetador).
- **Rationale**: Node trae servidor HTTP, `fetch`, criptografía, SQLite, compresión y ejecutor de pruebas
  integrados, lo que permite casi cero dependencias. Compilar con `tsc` evita depender de que la
  ejecución directa de `.ts` sea estable.
- **Alternatives considered**: Deno o Bun (también traen mucho integrado, pero cambian el ecosistema y el
  hospedaje); ejecutar `.ts` directo con type stripping de Node (más simple, pero conviene confirmarlo en
  la versión exacta; queda como mejora opcional).

## R2. Servidor web y vistas

- **Decision**: `node:http` con un enrutador propio pequeño (tabla de rutas con método, patrón, sección
  requerida y manejador). HTML generado en el servidor con plantillas literales y una función `html` que
  escapa todo por defecto. TypeScript de cliente mínimo (avance de búsquedas, casillas de portales)
  compilado a `public/js`. Formularios clásicos más `fetch` donde hace falta dinamismo.
- **Rationale**: 8 pantallas con poca interactividad no justifican React, Vue ni Express (prohibidos o
  innecesarios por el principio III). El enrutador propio permite declarar el permiso de sección en cada
  ruta y probarlo con TDD (FR-002, FR-003, FR-032a).
- **Alternatives considered**: Express o Fastify (ligeros, pero innecesarios); una SPA con React
  (prohibida); htmx (dependencia de cliente evitable para tan poca interacción).

## R3. Persistencia

- **Decision**: SQLite con el módulo integrado `node:sqlite` (`DatabaseSync`), archivo único con WAL,
  migraciones SQL numeradas aplicadas al arrancar, consultas SQL escritas a mano en repositorios.
- **Rationale**: decenas de usuarios y un solo proceso; SQLite basta y no requiere servidor aparte. El
  módulo integrado evita dependencias. Las pruebas usan `:memory:`.
- **Alternatives considered**: PostgreSQL (servidor extra sin necesidad a esta escala); `better-sqlite3`
  (dependencia nativa; queda como respaldo si `node:sqlite` diera problemas en la versión LTS elegida);
  un ORM (prohibido por la constitución).
- **Riesgo**: confirmar en la versión LTS exacta que `node:sqlite` ya no emite aviso experimental; si lo
  emite, se acepta mientras su API sea estable, y si no, se cambia a `better-sqlite3` detrás del mismo
  repositorio.

## R4. Inicio de sesión con Google (FR-007, FR-007a)

- **Decision**: flujo OpenID Connect "authorization code" con PKCE y `state` hacia Google, implementado con
  `fetch`; el ID token se verifica con **`jose`** contra las llaves públicas de Google (emisor, audiencia,
  expiración, `email_verified`). Alcances solo `openid email profile`. Si el correo no está dado de alta y
  activo, se rechaza sin crear cuenta.
- **Rationale**: verificar firmas de JWT a mano es fácil de hacer mal; `jose` no tiene dependencias, es
  pequeña y muy usada (justificación de dependencia, principio III).
- **Ficha de dependencia** (medida en el registro de npm el 2026-11-26): `jose` 6.2.x; resuelve la
  verificación de firmas JWS/JWT con llaves JWKS; lo nativo (`node:crypto`) solo da las primitivas, no el
  parseo ni las validaciones de JWT; tamaño desempaquetado ~217 KB; **0 dependencias transitivas**. El inicio de sesión no pide alcances
  de Sheets, así que no da acceso a datos (FR-007a).
- **Alternatives considered**: Passport u otras librerías de autenticación (más pesadas y con estrategias
  innecesarias); verificar el JWT con `node:crypto` a mano (posible, pero más riesgo que beneficio).

## R5. Sesiones y seguridad web (FR-001 a FR-008b)

- **Decision**: sesión en servidor (tabla `sessions`) con identificador aleatorio de 256 bits en cookie
  `HttpOnly; Secure; SameSite=Lax; Path=/`; expiración por 30 min de inactividad; token CSRF por sesión en
  todo formulario y petición que cambia datos; cabeceras `Content-Security-Policy` estricta (sin scripts en
  línea), `X-Content-Type-Options`, `Referrer-Policy`, `X-Robots-Tag: noindex` y `robots.txt` que bloquea
  todo (FR-008b). HTTPS lo pone el proxy (Caddy) y el servidor rechaza peticiones sin
  `X-Forwarded-Proto: https` fuera de desarrollo (FR-008a).
- **Rationale**: sesiones en servidor permiten cerrar sesión al instante y expulsar a usuarios dados de baja
  en su siguiente acción (FR-005, FR-033).
- **Alternatives considered**: JWT en cookie (no se pueden revocar al instante).

## R6. Cifrado de datos sensibles (FR-027, FR-017c)

- **Decision**: AES-256-GCM con `node:crypto`; llave de 32 bytes en la variable de entorno
  `DATA_ENCRYPTION_KEY`; un nonce aleatorio por valor; se cifran tokens de conexión y el contenido del CV.
- **Rationale**: nativo, estándar y probado; la base robada no expone tokens ni CV.
- **Alternatives considered**: cifrado de disco completo (no protege si se filtra el archivo de la base).

## R7. Ejecución de búsquedas en segundo plano (FR-016a a FR-016e)

- **Decision**: cola persistente en la tabla `search_jobs` del mismo SQLite; un trabajador dentro del mismo
  proceso toma búsquedas pendientes (hasta 4 a la vez en total, máximo 2 por usuario), ejecuta los
  portales en paralelo con `Promise.allSettled`, guarda avance por portal y resultados conforme llegan. Al
  arrancar, las búsquedas que quedaron "en curso" se reanudan o se marcan como fallidas. El navegador
  consulta el avance cada 3 s.
- **Rationale**: cumple que la búsqueda siga aunque se cierre la página, sin Redis ni procesos extra
  (principio V). La concurrencia limitada protege a los portales y el costo.
- **Alternatives considered**: Redis con BullMQ (infraestructura extra); procesos hijos por búsqueda
  (complejidad innecesaria); Server-Sent Events para el avance (posible después; sondear cada 3 s basta).

## R8. Adaptadores de portal (FR-011, FR-016, contrato en contracts/portal-adapter.md)

Interfaz común: `buscar(consulta, contexto) → resultados parciales + errores`. Cada adaptador se prueba
contra HTML/JSON grabado (tests/contract). Todos respetan pausas y reintentos; ninguno salta captchas.

| Portal | Decision | Conexión |
|---|---|---|
| OCC | `fetch` de `/empleos/de-{kw}/...?tm=30&page=N`, parseo con **`node-html-parser`**, selectores de la skill (`li[id^="jobcard"]`, etc.), pausas 500–700 ms, reintento a los 3 s ante 429. Si OCC requiriera JavaScript para listar, se usa un navegador sin interfaz **solo para OCC** (ver "Excepción OCC" abajo y FR-024a). | Ninguna |
| Hireline | `fetch` de `/mx/empleos?jd=1&k={kw}` y `/remoto/empleos?l=latam&k={kw}`; selectores `a.hl-vacancy-card`; descarta nav/header/footer antes de buscar palabras. | Ninguna |
| Michael Page | `fetch` de `/jobs/tecnolog%C3%ADas-de-la-informaci%C3%B3n?sort_by=most_recent&page=N` y `/jobs/ia`; detalle desde JSON-LD `JobPosting` (`datePosted`, `description`). Empresa = "Michael Page (cliente: …)". | Ninguna |
| Computrabajo | `fetch` de `mx.computrabajo.com/trabajo-de-{kw}[-en-ciudad-de-mexico\|-en-remoto\|-hibrido]?pubdate=N&p=N`; tarjetas `article.box_offer`; detalle desde JSON-LD `@graph` → `JobPosting`. | Ninguna |
| LinkedIn | Actor de Apify `curious_coder/linkedin-jobs-scraper` (listado público, sin cookies), con la cuenta de Apify **del usuario**. Nunca se usa la cuenta de LinkedIn del usuario. Confirmación si se piden más de 300 vacantes. | Apify (token del usuario) |
| Indeed | El conector de Indeed que usa la skill es exclusivo de Claude y no está disponible para un sitio propio, e Indeed no ofrece una API pública de búsqueda para terceros. **Decision**: usar un actor de Apify para Indeed con la misma conexión de Apify del usuario; el actor concreto se elige en implementación, con la misma prueba de contrato. | Apify (token del usuario) |

- **`node-html-parser`**: dependencia pequeña para leer HTML en Node, que no trae parser de DOM integrado;
  justificada porque OCC, Hireline y Computrabajo entregan HTML. Alternativas: `linkedom` o `cheerio`
  (más pesadas); expresiones regulares (frágiles y difíciles de probar).
- **Ficha de dependencia** (registro de npm, 2026-11-26): `node-html-parser` 9.0.x; resuelve parsear HTML
  y consultarlo con selectores CSS; Node no trae un parser de HTML ni `DOMParser`; tamaño propio ~672 KB y
  ~2 MB con todo su árbol; **9 dependencias transitivas** (`css-select`, `css-what`, `boolbase`,
  `nth-check`, `domhandler`, `domutils`, `domelementtype`, `dom-serializer`, `entities`), todas del mismo
  ecosistema y sin código nativo.
- **Riesgo**: la skill usaba un navegador para OCC. Primera tarea de implementación: comprobar con una
  prueba de contrato si el HTML de OCC trae las tarjetas sin ejecutar JavaScript.
- **Excepción OCC (FR-024a)**: si la comprobación confirma que OCC necesita JavaScript, el adaptador de OCC
  usa **`playwright-core`** con Chromium sin interfaz:
  - Solo `src/adapters/portals/occ-browser.ts` lo importa, mediante `import()` dinámico; ningún otro
    módulo ni portal puede usarlo (lo verifica una prueba que revisa las importaciones).
  - Un único navegador compartido, una sola página abierta a la vez, sin sesión iniciada ni cookies
    guardadas, con las pausas de 500–700 ms y la espera de 3 s ante 429; ante captcha o bloqueo devuelve
    `blocked` y no reintenta.
  - Recorre las mismas URLs y selectores de la skill y entrega el HTML ya renderizado al mismo parser que
    usa la versión con `fetch`, así la lógica de extracción y su prueba de contrato no cambian.
  - Se abre al empezar la parte de OCC de una búsqueda y se cierra al terminar o al cancelar.
- **Ficha de dependencia** (registro de npm, 2026-11-26): `playwright-core` 1.65.x; resuelve controlar un
  navegador sin interfaz para páginas que solo se llenan con JavaScript; Node no puede ejecutar el
  JavaScript de una página ni tiene DOM; tamaño desempaquetado ~13 MB; **0 dependencias transitivas**;
  **además requiere el binario de Chromium** (~150–200 MB), que en el contenedor se instala con el paquete
  del sistema y no con npm. Se prefirió a `puppeteer-core` (21 transitivas, ~27 MB) y a `playwright`
  completo (descarga navegadores por su cuenta). Es una excepción a la constitución III registrada en la
  tabla de Complexity Tracking del plan.

## R9. Conexiones personales (FR-025 a FR-029)

- **Decision**:
  - **Google Sheets**: OAuth 2.0 separado del inicio de sesión, con el alcance mínimo
    `https://www.googleapis.com/auth/drive.file` (solo archivos que crea el propio sitio), token de
    actualización cifrado, revocación al desconectar o eliminar la cuenta.
  - **Apify** (LinkedIn e Indeed): el usuario pega su token de API de Apify, que se valida contra la API de
    Apify antes de guardarlo cifrado. No es una contraseña: es un token revocable que el usuario genera en
    su consola de Apify, compatible con FR-026.
  - **Claude, ChatGPT y Gemini** (ranking): llave de API del usuario, validada y cifrada igual (ver R10).
- **Rationale**: alcances mínimos y conexiones por usuario (FR-028); cada quien paga lo suyo.
- **Alternatives considered**: alcance `spreadsheets` completo (da acceso a todas las hojas del usuario;
  innecesario); OAuth de Apify (no confirmado para apps de terceros; si existe, se puede cambiar sin
  tocar el dominio).

## R10. Ranking contra CV con IA (FR-017 a FR-017g)

- **Decision**: cada usuario conecta su propia llave de API de uno o más de los tres proveedores
  permitidos (Claude de Anthropic, ChatGPT de OpenAI, Gemini de Google) y elige cuál usar. Un puerto común
  `RankingProvider` en el dominio y un adaptador por proveedor en `src/adapters/ai/`:
  - El dominio arma el mismo encargo para los tres: criterios de FR-017a, lista de vacantes (id, título,
    empresa, modalidad, ubicación, sueldo, fecha, inglés, postulantes, descripción o tarjeta) y el mismo
    esquema JSON de salida (contracts/external-services.md). La respuesta de cualquier proveedor se valida
    igual en `src/validation`, así que el ranking es intercambiable.
  - Cada adaptador manda el CV en PDF directo con el mecanismo de documentos de su proveedor (sin librería
    para extraer texto) y pide salida estructurada con el esquema. Lotes de hasta 50 vacantes.
  - **Claude**: SDK oficial `@anthropic-ai/sdk` (la guía de la API de Claude exige el SDK en TypeScript),
    modelo `claude-opus-5-5`, `output_config.effort: "medium"`, salida estructurada con
    `output_config.format`, PDF como bloque `document` en base64, revisión de `stop_reason` (incluido
    `refusal`) y respaldo del servidor activado.
  - **ChatGPT y Gemini**: sus API REST con `fetch` nativo y salida con esquema JSON, para no sumar dos SDK
    (principio III). Cada uno con su prueba de contrato contra respuestas grabadas. El modelo de cada uno es
    configurable por el administrador del sistema (variables `OPENAI_RANKING_MODEL`,
    `GEMINI_RANKING_MODEL`); el modelo concreto y los nombres exactos de los campos de documento y de
    esquema se fijan en implementación con la documentación vigente de cada API.
- **Conexión**: el usuario pega su llave de API; el sitio la valida con una llamada barata de solo lectura
  (listar modelos) antes de guardarla cifrada (FR-026). Nunca se muestra de vuelta, solo sus últimos 4
  caracteres.
- **Quién paga**: el usuario, con la cuenta de su proveedor (FR-017e1). El sitio no tiene llaves propias de
  IA, así que desaparece el indicador `RANKING_ENABLED` y la llave `ANTHROPIC_API_KEY` del servidor.
- **Retención y entrenamiento (FR-017e)**: el sitio pide a cada proveedor no guardar cuando la API lo
  permite (por ejemplo, desactivar el guardado de respuestas en OpenAI) y no usa funciones que guarden
  archivos en el proveedor (se manda el PDF dentro de la petición, no se sube como archivo). Más allá de
  eso, la retención depende de los términos de la cuenta del usuario: las API comerciales de los tres no
  entrenan con los datos por defecto en planes de pago, pero sí retienen peticiones unos días para
  revisión de abuso, y el plan gratuito de Gemini puede usar los datos para mejorar sus modelos. El texto
  de consentimiento lo explica por proveedor; la versión del texto queda registrada (FR-017g).
- **Dependencia justificada**: solo `@anthropic-ai/sdk` (exigido por la guía de Claude); ChatGPT y Gemini
  van por `fetch`.
- **Ficha de dependencia** (registro de npm, 2026-11-26): `@anthropic-ai/sdk` 1.14.x; resuelve el cliente
  de la API de Claude con tipos, reintentos, errores tipados, salida estructurada y respaldo ante rechazos;
  `fetch` nativo bastaría técnicamente, pero la guía oficial de la API de Claude exige el SDK cuando existe
  para el lenguaje; tamaño desempaquetado ~18 MB (sobre todo declaraciones de tipos y varias compilaciones)
  y ~19 MB con su árbol; **7 dependencias transitivas** (`json-schema-to-ts`, `ts-algebra`,
  `@babel/runtime`, `standardwebhooks`, `@stablelib/base64`, `fast-sha256`, `@opentelemetry/api`). Es la
  dependencia más grande del proyecto; se acepta porque solo se carga en el adaptador de Claude y no impone
  arquitectura. Si se quisiera quitar, el adaptador es el único archivo afectado.
- **Alternatives considered**: llave del sitio para todos (descartada por el usuario); los SDK oficiales de
  OpenAI y Google (dos dependencias más, evitables con `fetch`); permitir cualquier proveedor compatible
  con la API de OpenAI (más superficie y menos confianza; el usuario limitó a los tres comerciales);
  extraer texto del PDF con `pdfjs-dist` (dependencia pesada e innecesaria si el PDF va directo).

## R11. Exportación (FR-018 a FR-021, contracts/export-formats.md)

- **Decision**:
  - **Excel**: escritor XLSX mínimo propio (`src/export/xlsx.ts`): genera las partes XML de SpreadsheetML
    (cadenas en línea, una hoja, encabezados en negrita) y las empaqueta en ZIP con `node:zlib`
    (`deflateRawSync`) y CRC32 propio. Se prueba con TDD leyendo el ZIP generado de vuelta.
  - **Google Sheets**: API de Sheets v4 con `fetch`: `spreadsheets.create` con título
    "{temas} - {AAAA-MM-DD HH:mm}" y luego `values.update` por bloques de 500 filas; devuelve el enlace.
- **Rationale**: un XLSX de una sola hoja de texto es un formato pequeño y estable; evita `exceljs`
  (pesada, muchas dependencias). Sheets por REST evita el SDK `googleapis` (enorme).
- **Alternatives considered**: CSV con extensión `.xlsx` (no es Excel real); `exceljs` o `xlsx`/SheetJS
  (pesadas o con licencia y distribución especiales); `googleapis` (decenas de MB).

## R12. Calidad y herramientas de desarrollo

- **Decision**: `node --test` con `--experimental-test-coverage` y umbrales de 90 % en `src/domain`;
  `tsc --noEmit` como puerta de tipos; **Biome** como linter y formateador (un solo binario, reglas
  `noExplicitAny` y `noNonNullAssertion` activas); `npm ci` con `package-lock.json` y versiones exactas.
- **Rationale**: herramientas ligeras y reemplazables (constitución III y Restricciones técnicas).
- **Alternatives considered**: Vitest o Jest (más dependencias que `node:test`); ESLint + Prettier (dos
  herramientas y muchos plugins).

## R13. Hospedaje (Clarificación 1)

- **Decision**: imagen de contenedor con Node LTS, el código compilado y un volumen para el archivo SQLite;
  detrás de Caddy con HTTPS automático, en un servidor pequeño (VPS o servicio de contenedores con volumen
  persistente). Respaldo diario del archivo SQLite cifrado fuera del servidor.
- **Rationale**: un proceso con estado local (SQLite y cola) necesita disco persistente; descarta
  plataformas sin estado o de funciones efímeras sin rediseñar.
- **Alternatives considered**: plataformas sin servidor o de funciones (no encajan con la cola en proceso
  ni con SQLite local); Kubernetes (excesivo para decenas de usuarios).

## R14. Registros técnicos y panel de salud (FR-030a a FR-030c, FR-035)

- **Decision**: registros JSON a la salida estándar con nivel, evento, portal y duración, nunca correos,
  CV, tokens ni filtros; tabla `portal_health_events` (portal, fecha, éxito o error y mensaje legible)
  agregada por día para el panel; tabla `audit_log` para acciones de administración, consentimiento y
  eliminaciones.
- **Rationale**: cubre la observabilidad que pidió la clarificación sin un sistema de métricas externo.

## Pendientes que no bloquean el plan

1. ~~Comprobar si el HTML de OCC lista vacantes sin JavaScript~~ Resuelto el 2026-11-27: no hace falta
   JavaScript, pero Cloudflare responde con su verificación al cliente honesto casi siempre. Decisión: por
   ahora el adaptador directo queda tal cual (se marca "bloqueado" sin evadir nada) y más adelante se
   explora un actor de Apify para OCC (T104a), porque OCC aporta muchas vacantes.
5. Hireline (2026-11-27): no responde desde el equipo de desarrollo. Decisión: el usuario guarda las
   páginas desde su navegador para grabar fixtures (T048); si tampoco abren, Hireline queda en el catálogo
   desactivado hasta que responda.
2. ~~Elegir el actor de Apify para Indeed~~ Resuelto el 2026-11-27: `valig/indeed-jobs-scraper` (43,700 usuarios,
   4.7, US$0.0001 por vacante, entrada con `country: "mx"`); comparación en `tests/fixtures/indeed/README.md`.
   Actores para OCC explorados (T104a) y sin adoptar todavía: ver `tests/fixtures/occ/README.md`.
3. ~~Fijar los campos de ChatGPT y Gemini~~ Resuelto el 2026-11-27 con la documentación vigente:
   ChatGPT usa `POST /v1/responses` con `input_file` + `file_data` (data URL), `text.format` json_schema
   estricto y `store: false`; Gemini usa `models/{modelo}:generateContent` con `inlineData` y
   `generationConfig.responseJsonSchema`. El esquema que se envía omite `minimum`/`maximum` (el rango lo
   valida el sitio). No se verificó en vivo: el proyecto no tiene llaves de IA; los códigos
   `insufficient_quota` (OpenAI) y `API_KEY_INVALID`/`RESOURCE_EXHAUSTED` (Gemini) no aparecían en las
   páginas leídas. El modelo sigue en `OPENAI_RANKING_MODEL` y `GEMINI_RANKING_MODEL`; la documentación
   recomienda `gpt-6.2-astra` para proyectos nuevos de OpenAI.
4. Redactar el texto de consentimiento por proveedor con un resumen de su política de retención (R10).

Resueltos: quién paga el ranking (cada usuario con su llave) y el acuerdo de retención cero del sitio (ya
no aplica, porque el sitio no tiene llave propia).
