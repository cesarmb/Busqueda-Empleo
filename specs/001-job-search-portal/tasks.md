---

description: "Lista de tareas del portal web de búsqueda de empleo multiportal"
---

# Tasks: Portal web de búsqueda de empleo multiportal

**Input**: Design documents from `/specs/001-job-search-portal/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: OBLIGATORIAS. La constitución (principio I, TDD no negociable) exige que cada tarea de
implementación tenga antes su prueba en rojo. En cada fase, las tareas de prueba van primero y MUST
ejecutarse y fallar antes de empezar la tarea de implementación que las hace pasar.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Proyecto único en la raíz del repositorio: `src/`, `tests/`, `public/` (ver plan.md, Project Structure).
- Pruebas: `tests/unit/` (dominio y validadores), `tests/contract/` (adaptadores contra fixtures),
  `tests/integration/` (servidor HTTP real + SQLite `:memory:` + dobles de servicios), `tests/fixtures/`.
- Reglas transversales de todas las tareas: TypeScript `strict` sin `any`; red, reloj, azar y servicios
  externos inyectados; ningún dato personal, llave ni token en registros; HTML siempre con la función `html`
  que escapa.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Inicializar el proyecto con las herramientas que fija la constitución.

- [X] T001 Inicializar el repositorio git en la raíz del proyecto (`C:\Cesar\CV\job-search`) con la rama `001-job-search-portal`, crear `.gitignore` con al menos `node_modules`, `dist`, `.env` y `*.sqlite*`, y hacer el primer commit con `.specify/`, `.claude/skills/`, `specs/` y `.gitignore`; a partir de aquí cada tarea termina con un commit pequeño y en verde (constitución, Flujo de desarrollo), y `package-lock.json` se versiona desde que se genera
- [X] T002 Crear `package.json` con `"type": "module"`, `"engines": { "node": ">=24" }`, dependencias de producción exactas `jose`, `node-html-parser`, `@anthropic-ai/sdk` y de desarrollo exactas `typescript`, `@biomejs/biome`, `@types/node`; scripts `typecheck` (`tsc --noEmit`), `lint` (`biome check .`), `test` (`node --test`), `test:coverage` (`node --test --experimental-test-coverage --test-coverage-include="src/domain/**" --test-coverage-lines=90 --test-coverage-branches=90`), `build` (`tsc -p tsconfig.json && tsc -p tsconfig.client.json`), `dev`, `start`; generar `package-lock.json` en la raíz
- [X] T003 Crear `tsconfig.json` (servidor: `strict`, `noImplicitAny`, `strictNullChecks`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `module`/`moduleResolution` `NodeNext`, `outDir` `dist`) y `tsconfig.client.json` (`src/client` → `public/js`, `lib` DOM) en la raíz
- [X] T004 [P] Crear `biome.json` con formato y linter activos, reglas `noExplicitAny` y `noNonNullAssertion` como error, y `noConsole` salvo en `src/logging.ts`
- [X] T005 [P] Completar `.gitignore` (agregar `public/js`) y crear `.env.example` con `PUBLIC_BASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `DATA_ENCRYPTION_KEY`, `SEED_ADMIN_EMAIL`, `DATABASE_PATH`, `OPENAI_RANKING_MODEL`, `GEMINI_RANKING_MODEL`, sin valores reales
- [X] T006 [P] Crear la estructura de carpetas de plan.md (`src/domain`, `src/validation`, `src/adapters/{portals,google,ai}`, `src/storage/{migrations,repositories}`, `src/jobs`, `src/export`, `src/web/{handlers,views}`, `src/client`, `public/css`, `tests/{unit,contract,integration,fixtures,helpers}`)
- [X] T007 [P] Crear dobles de prueba compartidos en `tests/helpers/fakes.ts`: `FakeClock` (fecha fija y avance manual, zona `America/Mexico_City`), `FakeHttpClient` (respuestas por URL desde archivos de `tests/fixtures/`), `SequentialIdGenerator` y `FakeRandom`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Configuración, base de datos, cifrado, servidor, enrutador con permisos, sesiones e inicio de
sesión con Google. Todas las historias dependen de esto.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Pruebas (escribir primero, deben fallar)

- [X] T008 [P] Prueba de configuración en `tests/unit/config.test.ts`: falla si falta cualquier variable de `.env.example`, si `DATA_ENCRYPTION_KEY` no decodifica a exactamente 32 bytes en base64, o si `PUBLIC_BASE_URL` no es URL; normaliza `SEED_ADMIN_EMAIL` a minúsculas
- [X] T009 [P] Prueba de cifrado en `tests/unit/adapters/crypto.test.ts`: AES-256-GCM cifra y descifra; dos cifrados del mismo texto difieren (nonce aleatorio inyectado); un byte alterado hace fallar el descifrado
- [X] T010 [P] Prueba de migraciones en `tests/integration/db.test.ts`: sobre `:memory:` crea todas las tablas de data-model.md, es idempotente al correr dos veces y siembra los seis portales `occ`, `hireline`, `indeed`, `michael_page`, `computrabajo`, `linkedin` activos, con `requires_connection = 'apify'` solo en `indeed` y `linkedin`
- [X] T011 [P] Prueba de plantillas en `tests/unit/web/html.test.ts`: la etiqueta `html` escapa `& < > " '` en todo valor interpolado y solo deja pasar fragmentos marcados como seguros por la propia función
- [X] T012 [P] Prueba de permisos en `tests/unit/domain/permissions.test.ts`: `maxSections('user')` = `home, search, portals, connect`; `maxSections('admin')` = esas más `admin_portals, admin_users`; rechaza asignar a un `user` una sección fuera de su máximo; un `admin` siempre conserva `admin_users`; al cambiar de rol las secciones se ajustan al máximo del nuevo rol (FR-032a–c)
- [X] T013 [P] Prueba de reglas de usuarios en `tests/unit/domain/users.test.ts`: correo en minúsculas y obligatorio, `name` de 1–100 caracteres, `role` ∈ `user | admin`, `status` ∈ `active | deactivated | erased`, transiciones `active→deactivated→active`, `erased` terminal, y "siempre existe al menos un admin con status = active" (FR-034)
- [X] T014 [P] Prueba del cliente HTTP en `tests/unit/adapters/http-client.test.ts` con `FakeClock`: pausa de 500–700 ms entre peticiones al mismo host, ante 429 espera 3 s y reintenta hasta 2 veces, cancela con `AbortSignal`, y aplica límite de tiempo por petición
- [X] T015 [P] Prueba del registro técnico en `tests/unit/logging.test.ts`: escribe JSON a la salida estándar y elimina de los campos cualquier correo, llave, token o texto de CV (FR-027)
- [X] T016 Prueba del enrutador en `tests/unit/web/router.test.ts`: sin sesión responde 302 a `/login`; sin la sección requerida responde 403; POST sin token CSRF o con token distinto responde 403; rutas públicas no exigen sesión
- [X] T017 Prueba de sesiones en `tests/integration/session.test.ts`: la cookie es `HttpOnly; Secure; SameSite=Lax; Path=/`; en base solo se guarda el hash SHA-256 del identificador; expira tras 30 min sin actividad (FR-006); una sesión de un usuario `deactivated` o `erased` se invalida en su siguiente petición (FR-033)
- [X] T018 [P] Prueba de contrato de Google OIDC en `tests/contract/google-oidc.test.ts` con JWKS y tokens de `tests/fixtures/google/`: rechaza firma inválida, `iss` o `aud` incorrectos, `exp` vencido y `email_verified = false`; arma la URL de autorización con alcances solo `openid email profile`, PKCE S256 y `state`
- [X] T019 Prueba de inicio de sesión en `tests/integration/auth.test.ts`: un correo dado de alta y activo crea sesión y redirige a `/`; un correo no dado de alta vuelve a `/login?e=denied` con mensaje genérico y no crea cuenta (FR-007); cancelar en Google deja en `/login` con mensaje claro; `state` usado o vencido (10 min) se rechaza
- [X] T020 Prueba de cabeceras en `tests/integration/server-headers.test.ts`: toda respuesta lleva la CSP de contracts/http-routes.md, `X-Content-Type-Options`, `Referrer-Policy`, `X-Robots-Tag: noindex, nofollow`; `/robots.txt` devuelve `Disallow: /`; fuera de desarrollo una petición sin `X-Forwarded-Proto: https` se redirige a https (FR-008a, FR-008b)
- [X] T021 Prueba de repositorios de usuarios y auditoría en `tests/integration/users-repo.test.ts`: unicidad de correo (en minúsculas), una alta guarda `maxSections(role)` completo en `user_sections`, cambio de estado persistido y registro en `audit_log` con actor, acción, objetivo y fecha
- [X] T022 Prueba del sembrado en `tests/integration/seed.test.ts`: crea el administrador de `SEED_ADMIN_EMAIL` con rol `admin` y estado `active` si no existe, no duplica al correr dos veces y reactiva y restaura el rol si alguien lo cambió

### Implementación

- [X] T023 [P] Implementar `src/config.ts` para pasar T008
- [X] T024 [P] Implementar `src/adapters/crypto.ts` (AES-256-GCM con `node:crypto`) para pasar T009
- [X] T025 Implementar `src/storage/db.ts` (`node:sqlite`, WAL, aplicación de migraciones numeradas) y `src/storage/migrations/001_init.sql` con todas las tablas, PK, FK, únicos e índices de data-model.md, incluido el sembrado de portales, para pasar T010
- [X] T026 [P] Implementar `src/web/views/html.ts` para pasar T011
- [X] T027 [P] Implementar `src/domain/permissions.ts` para pasar T012
- [X] T028 [P] Implementar `src/domain/users.ts` para pasar T013
- [X] T029 [P] Implementar `src/adapters/http-client.ts` para pasar T014
- [X] T030 [P] Implementar `src/logging.ts` para pasar T015
- [X] T031 Implementar `src/storage/repositories/users.ts` (alta, búsqueda por correo, secciones en `user_sections`, cambio de estado) y `src/storage/repositories/audit.ts` (tabla `audit_log`) para pasar T021
- [X] T032 Implementar `src/web/router.ts` para pasar T016
- [X] T033 Implementar `src/web/session.ts` y `src/storage/repositories/sessions.ts` para pasar T017
- [X] T034 [P] Implementar `src/adapters/google/oidc.ts` con `jose` y `src/storage/repositories/oauth-states.ts` (`code_verifier` cifrado, `expires_at` 10 min) para pasar T018
- [X] T035 Implementar `src/web/handlers/auth.ts` (`GET /login`, `GET /auth/google/start`, `GET /auth/google/callback`) y la vista `src/web/views/login.ts` para pasar T019
- [X] T036 Implementar `src/web/server.ts` (servidor `node:http`, cabeceras de seguridad, `robots.txt`, archivos de `public/`) para pasar T020
- [X] T037 Implementar `src/storage/seed.ts` para pasar T022
- [X] T038 Implementar `src/main.ts`: carga configuración, abre base, migra, siembra, arranca servidor; script `dev` con recarga en `package.json`

**Checkpoint**: Foundation ready - un administrador sembrado puede iniciar sesión con Google y el enrutador aplica permisos.

---

## Phase 3: User Story 1 - Buscar vacantes con filtros y ver resultados (Priority: P1) 🎯 MVP

**Goal**: Buscar en los portales públicos seleccionados, en segundo plano, con deduplicación, etiqueta de
inglés, historial de 30 días y, opcionalmente, ranking contra el CV con el proveedor de IA del usuario.

**Independent Test**: Con Michael Page y Computrabajo seleccionados, buscar "java", 30 días, híbrido y
remoto en Ciudad de México; cerrar la pestaña y volver: la búsqueda está en el historial con resultados
sin duplicados (quickstart escenarios 5, 6, 7).

### Pruebas para User Story 1 (escribir primero, deben fallar)

- [X] T039 [P] [US1] Prueba de validación de filtros en `tests/unit/domain/filters.test.ts`: `topics` 1–5 temas de 2–40 caracteres cada uno; `window_days` ∈ `1 | 7 | 15 | 30`; `modalities` "subconjunto no vacío de onsite, hybrid, remote"; `location` por defecto "Ciudad de México"; `salary_floor` "entero ≥ 0 en MXN mensuales, opcional" (FR-009)
- [X] T040 [P] [US1] Prueba de la regla geográfica en `tests/unit/domain/filters-geo.test.ts`: presencial e híbrido solo en la ubicación elegida; remoto en cualquier parte de México (FR-010)
- [X] T041 [P] [US1] Prueba de fechas en `tests/unit/domain/dates.test.ts` con `FakeClock`: "hoy" se calcula en hora de México y no en UTC; fechas exactas como AAAA-MM-DD; "hace 3 semanas" → "Hace ~3 semanas" con `published_approx = true`; filtro por ventana de días (FR-013)
- [X] T042 [P] [US1] Prueba de clasificación de inglés en `tests/unit/domain/english-level.test.ts`: solo devuelve las etiquetas de FR-014; "clases de inglés" como beneficio → `No especifica`; sin descripción leída → `No verificado`; "lectura técnica" agrega el sufijo; casos reales de las descripciones grabadas (C1 → avanzado, B2 → intermedio-avanzado, conversacional → intermedio)
- [X] T043 [P] [US1] Prueba de normalización y deduplicación en `tests/unit/domain/dedupe.test.ts`: `dedupe_key` = empresa + puesto en minúsculas, sin acentos ni "Sr/Senior/Híbrido/CDMX"; dos vacantes con la misma clave se fusionan conservando la de más datos y uniendo `portals` en orden (FR-015)
- [X] T044 [P] [US1] Prueba de la máquina de estados de búsqueda en `tests/unit/domain/search-job.test.ts`: transiciones `queued→running→done | done_with_failures | failed` y `queued|running→cancelled` de data-model.md; "como máximo 2 búsquedas queued o running por usuario" (FR-016d); estado final según portales fallidos
- [X] T045 [P] [US1] Prueba de orden de resultados en `tests/unit/domain/ordering.test.ts`: sin ranking, de más reciente a más antigua con aproximadas después de exactas del mismo rango; con ranking, por puntaje descendente y empates por fecha
- [X] T046 [P] [US1] Grabar fixtures sin datos personales en `tests/fixtures/michael-page/` (listado de TI página 0 y 1, detalle con JSON-LD) y escribir la prueba de contrato `tests/contract/portals/michael-page.test.ts` con los casos obligatorios de contracts/portal-adapter.md
- [X] T047 [P] [US1] Grabar fixtures en `tests/fixtures/computrabajo/` (listado `trabajo-de-java-en-ciudad-de-mexico?pubdate=30`, remoto, detalle con JSON-LD `@graph`) y escribir `tests/contract/portals/computrabajo.test.ts` con los casos obligatorios
- [X] T048 [P] [US1] Grabar fixtures en `tests/fixtures/hireline/` (`/mx/empleos?jd=1&k=java`, `/remoto/empleos?l=latam&k=java`, detalle con "Inglés : Nivel X") y escribir `tests/contract/portals/hireline.test.ts`, incluido que la palabra clave presente solo en la navegación no cuenta como coincidencia. Decisión del 2026-11-27: hireline.io no responde desde el equipo de desarrollo (curl y navegador integrado agotan el tiempo, aunque el DNS resuelve); el usuario guardará las páginas desde su navegador; si tampoco abren, Hireline queda en el catálogo desactivado hasta que responda
- [X] T049 [P] [US1] Comprobar si el HTML de OCC trae las tarjetas `li[id^="jobcard"]` sin JavaScript (pendiente 1 de research.md) y documentar el resultado en `tests/fixtures/occ/README.md`; si las trae, grabar fixtures y escribir `tests/contract/portals/occ.test.ts` con los casos obligatorios y el reintento ante 429; si no, grabar el HTML ya renderizado por un navegador y escribir `tests/contract/portals/occ.test.ts` contra un `BrowserPage` falso (interfaz mínima: abrir URL, esperar selector, leer HTML, cerrar) con los casos obligatorios, una sola página abierta a la vez y `blocked` ante captcha, más `tests/unit/architecture/browser-isolation.test.ts`, que falla si cualquier archivo de `src/` distinto de `src/adapters/portals/occ-browser.ts` importa `playwright-core` (FR-024a)
- [X] T050 [US1] (No aplica: T049 confirmó que OCC no exige JavaScript; ver tests/fixtures/occ/README.md.) Solo si T049 concluye que OCC exige JavaScript: prueba de la envoltura real en `tests/integration/occ-browser.test.ts`, que levanta con `node:http` una página local que llena sus tarjetas con JavaScript y comprueba que `occ-browser.ts` abre la URL, espera el selector, devuelve el HTML renderizado, mantiene una sola página abierta y cierra el navegador al cancelar; se omite con un mensaje claro si no existe `CHROMIUM_PATH`, y en el contenedor de integración continua sí corre
- [X] T051 [US1] Prueba de integración del orquestador en `tests/integration/run-search.test.ts` con adaptadores falsos: consulta solo portales seleccionados y activos (FR-011); un portal que falla no detiene a los demás y queda en `progress` con su error (FR-016); guarda resultados conforme llegan; cancelar detiene los adaptadores vía `AbortSignal`; registra un evento por portal en `portal_health_events`; con `FakeClock`, un portal que pasa de 150 s (contando la espera de turno) queda fallido por "tiempo agotado", conserva sus resultados parciales y la búsqueda termina con los demás (FR-016f)
- [X] T052 [US1] Prueba de la cola en `tests/integration/queue.test.ts`: toma búsquedas `queued` con un máximo de 4 en total y 2 por usuario; al reiniciar, las búsquedas `running` se reanudan o se marcan `failed`; la búsqueda sigue aunque el usuario cierre sesión (FR-016a)
- [X] T053 [US1] Prueba de las rutas de búsqueda en `tests/integration/search-routes.test.ts`: `POST /search` crea búsqueda; 422 sin portales seleccionados (Historia 1, escenario 5); 409 con 2 en curso; `GET /search/:id` de otro usuario → 404 (FR-016e); `GET /search/:id/progress` devuelve el JSON del contrato; `POST /search/:id/cancel`; el historial solo muestra búsquedas propias de los últimos 30 días; `GET /search/:id?page=N` muestra 50 filas por página con controles de anterior y siguiente y el total de resultados (FR-012a)
- [X] T054 [P] [US1] Prueba del armado y validación del ranking en `tests/unit/domain/ranking.test.ts` y `tests/unit/validation/ranking-output.test.ts`: los criterios de FR-017a aparecen en el encargo; lotes de hasta 50 vacantes; se rechaza la salida con ids desconocidos, ids repetidos, vacantes faltantes o `score` fuera de 0–100; `why` termina indicando "descripción leída" o "solo con tarjeta" según `source` (FR-017b)
- [X] T055 [P] [US1] Prueba de contrato del proveedor Claude en `tests/contract/ai/claude.test.ts` con el cliente del SDK sustituido: usa `claude-opus-5-5`, `output_config.effort: "medium"`, el PDF como bloque `document` en base64 y `output_config.format` con el esquema de contracts/external-services.md; `stop_reason = "refusal"` → `refused`; 401 → `invalid_key`
- [X] T056 [P] [US1] Prueba de contrato del proveedor ChatGPT en `tests/contract/ai/openai.test.ts` con respuestas grabadas en `tests/fixtures/ai/openai/`: PDF en línea, salida con esquema JSON estricto, guardado de respuestas desactivado, modelo de `OPENAI_RANKING_MODEL`, y el mapeo de errores del contrato
- [X] T057 [P] [US1] Prueba de contrato del proveedor Gemini en `tests/contract/ai/gemini.test.ts` con respuestas grabadas en `tests/fixtures/ai/gemini/`: PDF como dato en línea, salida JSON con esquema, modelo de `GEMINI_RANKING_MODEL`, y el mapeo de errores del contrato
- [X] T058 [US1] Prueba de CV y consentimiento en `tests/integration/cv-routes.test.ts`: `POST /cv` acepta PDF de hasta 5 MB y responde 413 si es mayor y 415 si no es PDF; el CV se guarda cifrado y no es visible para otros usuarios ni para administradores (FR-017c); `POST /cv/delete` lo borra; `POST /cv/consent` y `/cv/consent/revoke` por `provider` registran `granted_at`, `revoked_at` y `text_version` y escriben `cv_consent_granted` o `cv_consent_revoked` en `audit_log` sin datos personales en `details` (FR-017d1, FR-017f, FR-017g)
- [X] T059 [US1] Prueba de ranking de punta a punta en `tests/integration/ranking.test.ts` con un `RankingProvider` falso: con CV, proveedor preferido conectado y consentimiento vigente la búsqueda termina con `rank`, `score`, `why` y orden por puntaje; sin consentimiento, sin proveedor o sin CV no se llama al proveedor y `ranking_status = none`; un error del proveedor deja `ranking_status = failed` con `ranking_error` legible y `POST /search/:id/rerank` lo recalcula; un error `invalid_key` además marca la conexión `ai_*` como `expired` y el mensaje pide reconectarla en Conectar (FR-017 a FR-017e1, FR-029)
- [X] T060 [P] [US1] Prueba del modelo de avance en `tests/unit/client/search-progress-model.test.ts`: funciones puras que, a partir del JSON de `/search/:id/progress`, calculan el texto y estado por portal, indican cuándo dejar de consultar (estados terminales) y el intervalo de 3 s; sin DOM ni red
- [X] T061 [P] [US1] Prueba de la envoltura de avance en `tests/unit/client/search-progress-dom.test.ts` con un `document` falso mínimo (solo `querySelector`, `textContent` y `dataset`) y un `fetch` y temporizador inyectados: pinta en los elementos esperados lo que calcula el modelo, deja de consultar al llegar a un estado terminal y no hace nada si la página no tiene el contenedor de avance

### Implementación para User Story 1

- [X] T062 [P] [US1] Implementar `src/domain/filters.ts` y `src/validation/filters.ts` para pasar T039 y T040
- [X] T063 [P] [US1] Implementar `src/domain/dates.ts` para pasar T041
- [X] T064 [P] [US1] Implementar `src/domain/english-level.ts` para pasar T042
- [X] T065 [P] [US1] Implementar `src/domain/vacancy.ts` y `src/domain/dedupe.ts` para pasar T043
- [X] T066 [P] [US1] Implementar `src/domain/search-job.ts` para pasar T044
- [X] T067 [P] [US1] Implementar `src/domain/ordering.ts` para pasar T045
- [X] T068 [US1] Definir los tipos del contrato `PortalQuery`, `PortalContext`, `RawVacancy`, `PortalOutcome`, `PortalError` y `PortalAdapter` en `src/adapters/portals/types.ts`, copiados de contracts/portal-adapter.md
- [X] T069 [P] [US1] Implementar `src/adapters/portals/michael-page.ts` (categoría de TI y `/jobs/ia`, detalle por JSON-LD, empresa "Michael Page (cliente: …)") para pasar T046
- [X] T070 [P] [US1] Implementar `src/adapters/portals/computrabajo.ts` (URLs con `-en-ciudad-de-mexico`, `-en-remoto`, `-hibrido`, `?pubdate=N&p=N`, tarjetas `article.box_offer`, detalle JSON-LD) para pasar T047
- [X] T071 [P] [US1] Implementar `src/adapters/portals/hireline.ts` con `node-html-parser` para pasar T048
- [X] T072 [P] [US1] Implementar `src/adapters/portals/occ.ts` según el resultado de T049 para pasar sus pruebas; si OCC exige JavaScript, agregar `playwright-core` con versión exacta a `package.json` e implementar `src/adapters/portals/occ-browser.ts` para pasar T050 (único importador, con `import()` dinámico, Chromium del sistema vía `CHROMIUM_PATH`, un navegador compartido y una página a la vez) que entrega el HTML renderizado al mismo parser de `occ.ts`; agregar `CHROMIUM_PATH` a `.env.example` y a `src/config.ts`
- [X] T073 [US1] Implementar `src/storage/repositories/searches.ts`, `src/storage/repositories/vacancies.ts` (único por `search_job_id` + `dedupe_key`) y `src/storage/repositories/health.ts` (inserción de `portal_health_events`)
- [X] T074 [US1] Implementar `src/jobs/run-search.ts` (portales con `Promise.allSettled`, etiqueta de inglés, deduplicación, guardado incremental, avance, cancelación, eventos de salud) para pasar T051
- [X] T075 [US1] Implementar `src/jobs/queue.ts` y arrancarla en `src/main.ts` para pasar T052
- [X] T076 [US1] Implementar `src/web/handlers/search.ts` (`GET/POST /search`, `GET /search/:id`, `/progress`, `/cancel`) y `src/web/views/search.ts` (filtros, búsquedas en curso con avance por portal, historial, tabla con columnas de FR-012, mensaje "sin resultados" con sugerencia, aviso de portales fallidos, paginación de 50 filas con anterior, siguiente y total según FR-012a) para pasar T053
- [X] T077 [P] [US1] Implementar `src/client/search-progress-model.ts` (lógica pura) para pasar T060 y `src/client/search-progress.ts` como envoltura delgada (recibe `document`, `fetch` y temporizador por parámetro) que solo hace `fetch` cada 3 s y pinta en el DOM lo que calcula el modelo, para pasar T061
- [X] T078 [US1] Implementar el puerto `RankingProvider` en `src/domain/ranking-provider.ts`, `src/domain/ranking.ts` y `src/validation/ranking-output.ts` para pasar T054
- [X] T079 [P] [US1] Implementar `src/adapters/ai/claude.ts` con `@anthropic-ai/sdk` para pasar T055 (fallbacks del servidor activados)
- [X] T080 [P] [US1] Implementar `src/adapters/ai/openai.ts` con `fetch` para pasar T056; fijar el modelo por defecto y los campos exactos con la documentación vigente (pendiente 3 de research.md)
- [X] T081 [P] [US1] Implementar `src/adapters/ai/gemini.ts` con `fetch` para pasar T057; fijar el modelo por defecto y los campos exactos con la documentación vigente (pendiente 3)
- [X] T082 [US1] Implementar `src/storage/repositories/cvs.ts` (contenido cifrado, un CV por usuario) y `src/storage/repositories/consents.ts` (por `provider`, historial), `src/web/handlers/cv.ts` con escritura en `audit_log`, y los textos de consentimiento por proveedor con versión en `src/web/views/consent-texts.ts` (qué se envía, a qué proveedor, retención según la cuenta del usuario y aviso de planes gratuitos, FR-017e; pendiente 4) para pasar T058
- [X] T083 [US1] Integrar el ranking en `src/jobs/run-search.ts` (lotes de 50, guardado de `rank`, `score`, `why`, `score_source`, `ranking_provider`, `ranking_status`, `ranking_error`) y agregar `POST /search/:id/rerank` en `src/web/handlers/search.ts` para pasar T059

**Checkpoint**: User Story 1 funciona por sí sola con los portales públicos; el ranking queda listo y se
activa en cuanto el usuario conecta un proveedor de IA (T112, US5).

---

## Phase 4: User Story 2 - Iniciar y cerrar sesión con roles (Priority: P1)

**Goal**: Menú lateral según rol y permisos, Home de bienvenida, cierre de sesión y acceso denegado por URL.

**Independent Test**: Con una cuenta de usuario y otra de administrador, cada una ve su menú, llega a Home
y tras cerrar sesión ya no abre ninguna sección (quickstart escenarios 1, 2, 16).

### Pruebas para User Story 2 (escribir primero, deben fallar)

- [X] T084 [P] [US2] Prueba de la plantilla base en `tests/unit/web/layout.test.ts`: la barra lateral izquierda muestra solo las secciones del usuario en el orden Home, Buscar, Portales, Conectar, Administrar portales, Administrar usuarios, y siempre Cerrar sesión como formulario POST con CSRF (FR-002)
- [X] T085 [US2] Prueba de acceso en `tests/integration/access.test.ts`: Home muestra la bienvenida con el nombre (FR-008); `POST /logout` invalida la sesión y luego `/search` redirige a `/login` (FR-005); una sección sin permiso abierta por URL responde 403 sin contenido (FR-003); tras 30 min sin actividad se pide iniciar sesión otra vez

### Implementación para User Story 2

- [X] T086 [P] [US2] Implementar `src/web/views/layout.ts` y `public/css/app.css` para pasar T084
- [X] T087 [US2] Implementar `src/web/handlers/home.ts`, `src/web/views/home.ts`, `POST /logout` en `src/web/handlers/auth.ts` y la página 403 "Sin acceso" en `src/web/views/forbidden.ts`; aplicar la plantilla base a todas las vistas existentes, para pasar T085

**Checkpoint**: User Stories 1 y 2 funcionan; el MVP es usable por personas invitadas.

---

## Phase 5: User Story 3 - Exportar resultados a Excel y a Google Sheets (Priority: P2)

**Goal**: Descargar XLSX y exportar a una hoja nueva de Google Sheets con las mismas columnas y filas que la
búsqueda completa.

**Independent Test**: Tras una búsqueda con resultados, descargar el Excel y exportar a Google Sheets; ambos
tienen las mismas filas y columnas que la tabla (quickstart escenarios 8, 9).

### Pruebas para User Story 3 (escribir primero, deben fallar)

- [X] T088 [P] [US3] Prueba de columnas y valores en `tests/unit/export/columns.test.ts`: sin ranking `Puesto, Empresa, Link, Modalidad, Ubicación, Sueldo, Publicada (aprox.), Tema, Idioma, Portal`; con ranking `Ranking` al inicio y `Puntaje (0-100), Por qué` al final; `Portal` unido con " / "; Sueldo vacío → "Sueldo no publicado" (contracts/export-formats.md)
- [X] T089 [P] [US3] Prueba del escritor XLSX en `tests/unit/export/xlsx.test.ts`: el ZIP generado se puede leer de vuelta, contiene una hoja "Resultados" con encabezados en negrita, conserva comas, comillas, saltos de línea y acentos, y escribe Ranking y Puntaje como números; nombre `vacantes-{temas}-{AAAA-MM-DD}.xlsx` sin acentos
- [X] T090 [P] [US3] Prueba de contrato de Google Sheets en `tests/contract/google/sheets.test.ts` con respuestas grabadas: crea la hoja con título `{temas} - {AAAA-MM-DD HH:mm}` en hora de México, escribe en bloques de 500 filas y devuelve la URL; 401 o `invalid_grant` → conexión `expired` (FR-029)
- [X] T091 [US3] Prueba de las rutas de exportación en `tests/integration/export-routes.test.ts`: `GET /search/:id/export.xlsx` incluye todas las filas, no solo la página visible; 409 sin resultados y botones deshabilitados en la vista (FR-021); `POST /search/:id/export/sheets` crea una hoja nueva por llamada y registra la exportación sin tocar las anteriores (FR-020); 412 si Google Sheets no está conectado, sin perder los resultados

### Implementación para User Story 3

- [X] T092 [P] [US3] Implementar `src/export/columns.ts` para pasar T088
- [X] T093 [P] [US3] Implementar `src/export/xlsx.ts` (SpreadsheetML, ZIP con `node:zlib` `deflateRawSync` y CRC32 propio) para pasar T089
- [X] T094 [P] [US3] Implementar `src/adapters/google/sheets.ts` y `src/export/sheets-export.ts` con `fetch` para pasar T090
- [X] T095 [US3] Implementar `src/storage/repositories/exports.ts`, las rutas de exportación en `src/web/handlers/search.ts` y los botones en `src/web/views/search.ts` para pasar T091

**Checkpoint**: La exportación a Excel funciona sola; la de Google Sheets se completa en cuanto existe la
conexión de T108 (US5).

---

## Phase 6: User Story 4 - Elegir los portales donde buscar (Priority: P2)

**Goal**: Lista de portales activos con casillas, aviso de conexión requerida y selección guardada por usuario.

**Independent Test**: Marcar solo dos portales, salir y volver: la selección se conserva y la siguiente
búsqueda usa solo esos dos (quickstart escenario 4).

### Pruebas para User Story 4 (escribir primero, deben fallar)

- [X] T096 [US4] Prueba de portales en `tests/integration/portals-routes.test.ts`: `GET /portals` lista solo portales activos con su casilla, si requieren conexión, si esa conexión está activa y la marca "con fallas"; `POST /portals/selection` guarda la selección y persiste entre sesiones (FR-022, FR-023); marcar un portal sin su conexión muestra el aviso de conectarlo (Historia 4, escenario 2); un portal desactivado no aparece ni se usa (Historia 4, escenario 3); un usuario nuevo empieza con todos los portales activos seleccionados; un portal "no disponible" (FR-024a) se muestra con su motivo
- [X] T097 [P] [US4] Prueba del modelo de casillas en `tests/unit/client/portal-toggles-model.test.ts`: función pura que, dada la selección y el estado de las conexiones, decide qué aviso mostrar al marcar un portal que requiere una conexión inactiva y qué datos enviar a `POST /portals/selection`; sin DOM ni red
- [X] T098 [P] [US4] Prueba de la envoltura de casillas en `tests/unit/client/portal-toggles-dom.test.ts` con un `document` falso mínimo y un `fetch` inyectado: al cambiar una casilla muestra el aviso que decide el modelo y envía la selección con el token CSRF de la página

### Implementación para User Story 4

- [X] T099 [US4] Implementar `src/storage/repositories/portals.ts` y `src/storage/repositories/portal-selection.ts`, y la selección inicial con todos los portales activos al dar de alta en `src/storage/repositories/users.ts`
- [X] T100 [US4] Implementar `src/web/handlers/portals.ts` y `src/web/views/portals.ts` para pasar T096, `src/client/portal-toggles-model.ts` (lógica pura) para pasar T097 y `src/client/portal-toggles.ts` como envoltura delgada de DOM (recibe `document` y `fetch` por parámetro) para pasar T098

**Checkpoint**: Las historias 1 a 4 funcionan de forma independiente.

---

## Phase 7: User Story 5 - Conectar las herramientas necesarias (Priority: P2)

**Goal**: Conectar y desconectar Google Sheets, Apify (LinkedIn e Indeed) y las llaves de Claude, ChatGPT y
Gemini; elegir el proveedor de IA; habilitar los portales que dependen de Apify.

**Independent Test**: Conectar Google Sheets, verlo "conectada", desconectarlo y verlo "sin conectar";
pegar una llave de IA válida y una inválida (quickstart escenarios 9, 10, 11a, 11b).

### Pruebas para User Story 5 (escribir primero, deben fallar)

- [X] T101 [P] [US5] Prueba del repositorio de conexiones en `tests/integration/connections-repo.test.ts`: único por (`user_id`, `tool`); `tool` ∈ `google_sheets | apify | ai_anthropic | ai_openai | ai_gemini`; `secret` cifrado y nunca devuelto; `secret_hint` = últimos 4 caracteres; "como máximo una en true por usuario" para `preferred_for_ranking`; un solo proveedor de IA queda preferido automáticamente
- [X] T102 [P] [US5] Prueba de contrato de Apify en `tests/contract/apify.test.ts` con respuestas grabadas: valida el token con una llamada de solo lectura; ejecuta un actor, espera y lee el dataset por páginas; 401 → `expired`
- [X] T103 [P] [US5] Prueba de contrato del adaptador de LinkedIn en `tests/contract/portals/linkedin.test.ts` con el dataset grabado de la prueba del 2026-11-26 en `tests/fixtures/linkedin/`: entrada `keywords`, `location`, `datePosted` según `windowDays`, `limitPerSource`, `scrapeCompany: false`; mapea `postedAt`, `applicantsCount`, `descriptionText` y `link` sin parámetros; sin token → `connection` sin peticiones; nunca usa la cuenta de LinkedIn del usuario
- [X] T104 [P] [US5] Elegir el actor de Apify para Indeed (pendiente 2 de research.md), documentarlo en `tests/fixtures/indeed/README.md`, grabar fixtures y escribir `tests/contract/portals/indeed.test.ts` con los casos obligatorios
- [X] T104a [P] [US5] Explorar un actor de Apify para OCC (decisión del 2026-11-27: el sitio responde con la verificación de Cloudflare al cliente honesto, pero OCC aporta muchas vacantes). Elegir un actor confiable, documentarlo en `tests/fixtures/occ/README.md`, grabar fixtures y escribir la prueba de contrato; si se adopta, OCC pasa a requerir la conexión de Apify como LinkedIn e Indeed y el adaptador directo queda como respaldo
- [X] T105 [US5] Prueba de confirmación de costo en `tests/integration/apify-cost.test.ts`: si una búsqueda pediría más de 300 vacantes en total a Apify, `POST /search` responde pidiendo confirmación con el estimado y solo crea la búsqueda tras confirmar
- [X] T106 [US5] Prueba de rutas de conexión en `tests/integration/connect-routes.test.ts`: `GET /connect` lista Google Sheets, Apify, Claude, ChatGPT y Gemini con estado y últimos 4 caracteres; OAuth de Google Sheets con alcance `drive.file` y `access_type=offline`, separado del inicio de sesión (FR-007a); autorización cancelada deja "sin conectar" con motivo; `POST /connect/apify` y `POST /connect/ai/:provider` validan antes de guardar y responden 422 con llave inválida o proveedor no permitido (FR-017d, FR-026); `POST /connect/ai/preferred` cambia el proveedor; desconectar revoca y marca dependientes no disponibles; si durante una búsqueda Apify responde 401, la conexión queda `expired`, LinkedIn e Indeed fallan con el motivo y `/connect` la muestra como "caducada" con el botón para reconectar (FR-029)

### Implementación para User Story 5

- [X] T107 [US5] Implementar `src/storage/repositories/connections.ts` para pasar T101
- [X] T108 [US5] Implementar el OAuth de Google Sheets (`GET /connect/google/start`, `GET /connect/google/callback`, revocación) en `src/web/handlers/connect.ts` y `src/adapters/google/sheets-auth.ts`
- [X] T109 [P] [US5] Implementar `src/adapters/apify.ts` para pasar T102
- [X] T110 [P] [US5] Implementar `src/adapters/portals/linkedin.ts` para pasar T103
- [X] T111 [P] [US5] Implementar `src/adapters/portals/indeed.ts` para pasar T104
- [X] T112 [US5] Implementar `POST /connect/apify`, `POST /connect/ai/:provider` (valida con `RankingProvider.validateKey`), `POST /connect/ai/preferred`, `POST /connect/:tool/disconnect` y la vista `src/web/views/connect.ts` para pasar T106
- [X] T113 [US5] Implementar la confirmación de costo de Apify en `src/web/handlers/search.ts` y `src/web/views/search.ts` para pasar T105, y pasar el token de Apify del usuario al contexto de LinkedIn e Indeed en `src/jobs/run-search.ts`

**Checkpoint**: Con conexiones activas, la búsqueda incluye LinkedIn e Indeed, el ranking funciona con la
llave del usuario y la exportación a Google Sheets se completa.

---

## Phase 8: User Story 6 - Administrar usuarios y permisos (Priority: P3)

**Goal**: Altas, permisos por sección, cambio de rol, baja lógica, reactivación y eliminación definitiva a
petición, con auditoría.

**Independent Test**: Crear un usuario con solo Home y Buscar, entrar con él y ver solo esas secciones;
darlo de baja con su sesión abierta y comprobar que queda fuera; eliminarlo y comprobar que no queda nada
recuperable (quickstart escenarios 3, 12, 13, 14).

### Pruebas para User Story 6 (escribir primero, deben fallar)

- [X] T114 [US6] Prueba de administración de usuarios en `tests/integration/admin-users.test.ts`: alta con correo, nombre y rol, 409 si el correo existe (FR-031); `POST /admin/users/:id/sections` con una sección fuera del máximo del rol → 422 (FR-032a); cambio de rol ajusta secciones (FR-032b); el último administrador activo no se puede dar de baja ni perder el rol (FR-034); baja lógica cierra sus sesiones y cancela sus búsquedas en curso (FR-033); reactivar un `erased` → 422 (FR-033c); los cambios de permisos aplican en la siguiente acción del usuario; si dos administradores editan a la vez, gana el último guardado y el otro ve el aviso de que los datos cambiaron (comparando `updated_at`)
- [X] T115 [US6] Prueba de eliminación definitiva en `tests/integration/admin-erase.test.ts`: exige `confirm` igual al correo del usuario (FR-033b); borra CV, consentimientos, búsquedas, vacantes, exportaciones, selección de portales y conexiones, revocando en Google cuando se puede (FR-033a); deja `status = erased`, `name = "Cuenta eliminada"` y el correo como hash irreversible; conserva y agrega registros en `audit_log`
- [X] T116 [P] [US6] Prueba de auditoría en `tests/integration/audit.test.ts`: altas, bajas, reactivaciones, eliminaciones, cambios de secciones y de rol quedan con actor, acción, objetivo y fecha, sin datos personales en `details` (FR-035)

### Implementación para User Story 6

- [X] T117 [US6] Implementar `src/web/handlers/admin-users.ts` y `src/web/views/admin-users.ts` (lista, alta, secciones, rol, baja, reactivación) con registro en auditoría para pasar T114 y T116
- [X] T118 [US6] Implementar la eliminación definitiva en `src/domain/erase-user.ts` y `POST /admin/users/:id/erase` con pantalla de confirmación que dice qué se borra y que no se puede deshacer, para pasar T115

**Checkpoint**: El administrador puede operar el sitio con varias personas.

---

## Phase 9: User Story 7 - Administrar el catálogo de portales (Priority: P3)

**Goal**: Activar y desactivar portales del catálogo cerrado y ver su salud de los últimos 7 días.

**Independent Test**: Desactivar un portal y comprobar que desaparece para un usuario; provocar 3 fallas
seguidas y ver la marca "con fallas" (quickstart escenario 15).

### Pruebas para User Story 7 (escribir primero, deben fallar)

- [X] T119 [P] [US7] Prueba de salud de portal en `tests/unit/domain/portal-health.test.ts`: agrega por portal los últimos 7 días (consultas correctas, fallidas, última correcta, último error con fecha); "con fallas" cuando las 3 consultas más recientes fallaron; nunca se desactiva solo (FR-030a, FR-030c)
- [X] T120 [US7] Prueba de administración de portales en `tests/integration/admin-portals.test.ts`: la lista solo contiene portales del catálogo cerrado, sin opción de registrar uno nuevo; desactivar oculta el portal a todos y lo excluye de búsquedas sin borrar su historial; reactivarlo no lo marca para nadie; el panel no muestra correos, filtros ni resultados (FR-030, FR-030b); cada cambio queda en auditoría

### Implementación para User Story 7

- [X] T121 [P] [US7] Implementar `src/domain/portal-health.ts` y las consultas de agregación en `src/storage/repositories/health.ts` para pasar T119
- [X] T122 [US7] Implementar `src/web/handlers/admin-portals.ts` y `src/web/views/admin-portals.ts` para pasar T120, y mostrar la marca "con fallas" también en `src/web/views/portals.ts`

**Checkpoint**: Todas las historias funcionan de forma independiente.

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: Retención, despliegue, cumplimiento de las puertas de calidad y validación final.

- [X] T123 Prueba y tarea de purga diaria en `tests/integration/retention.test.ts` y `src/jobs/retention.ts`: borra búsquedas, vacantes y exportaciones de más de 30 días, eventos de salud de más de 30 días y sesiones vencidas; conserva la auditoría al menos 1 año (data-model.md, Retención)
- [X] T124 [P] Prueba de tiempos en `tests/integration/performance.test.ts` con `FakeClock` y adaptadores falsos que simulan la latencia medida de cada portal (incluido Apify ~25 s): los primeros resultados se guardan antes de 1 min y la búsqueda termina antes de 3 min con los seis portales, tanto con 1 búsqueda como con 4 simultáneas de usuarios distintos (OCC con navegador atendiendo una página a la vez); ninguna búsqueda pasa de 3 min gracias al límite de 150 s por portal (FR-016f); si no se cumple, ajustar la concurrencia de `src/jobs/queue.ts` y `src/jobs/run-search.ts` (SC-002)
- [X] T125 [P] Prueba de permisos de todas las rutas en `tests/integration/route-permissions.test.ts`: recorre la tabla de `specs/001-job-search-portal/contracts/http-routes.md` y comprueba para cada ruta la respuesta sin sesión, con rol usuario, con rol usuario sin la sección, con rol administrador y con una cuenta dada de baja (SC-004)
- [X] T126 [P] Revisar con una prueba en `tests/integration/no-secrets-in-logs.test.ts` que un flujo completo (login, búsqueda con ranking, exportación, conexión de llaves) no deja correos, llaves, tokens ni texto de CV en la salida de registros (FR-027)
- [X] T127 [P] Crear `Dockerfile` (Node LTS, `npm ci --omit=dev`, `npm run build`, usuario sin privilegios, volumen para `DATABASE_PATH`; si T072 activó la excepción de OCC, instalar Chromium con el paquete del sistema y fijar `CHROMIUM_PATH`) y `deploy/Caddyfile` con HTTPS automático y `X-Forwarded-Proto` hacia la app (research R13)
- [X] T128 [P] Documentar en `README.md` la configuración de Google Cloud (credencial OAuth y direcciones de regreso), las variables de entorno, el respaldo diario cifrado del archivo SQLite y su restauración
- [X] T129 [P] Revisar accesibilidad básica de las vistas en `src/web/views/`: etiquetas en todos los campos, foco visible, contraste y navegación con teclado de la barra lateral
- [X] T130 Ejecutar las puertas de calidad (`npm run typecheck`, `npm run lint`, `npm run test:coverage` con ≥ 90 % en `src/domain`) y corregir lo que falle
- [X] T131 Ejecutar los escenarios 1 a 19 de `specs/001-job-search-portal/quickstart.md` contra el sitio en local y registrar el resultado en `specs/001-job-search-portal/checklists/quickstart-run.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sin dependencias.
- **Foundational (Phase 2)**: depende de Setup y bloquea todas las historias.
- **Historias (Phases 3–9)**: dependen de Foundational; pueden avanzar en paralelo o en orden de prioridad.
- **Polish (Phase 10)**: depende de las historias que se quieran entregar.

### User Story Dependencies

- **US1 (P1)**: tras Foundational, independiente con los portales públicos. El ranking de punta a punta
  necesita una llave de IA conectada (T112, US5); sus pruebas usan un proveedor falso y no dependen de US5.
- **US2 (P1)**: tras Foundational; envuelve con la plantilla base las vistas que ya existan.
- **US3 (P2)**: necesita búsquedas guardadas (T073 de US1). Excel es independiente; Google Sheets necesita
  la conexión de T108 (US5).
- **US4 (P2)**: tras Foundational; la búsqueda (US1) ya funciona sin US4 gracias a la selección inicial.
- **US5 (P2)**: tras Foundational; LinkedIn e Indeed se suman al orquestador de US1 (T074).
- **US6 (P3)**: tras Foundational; la eliminación definitiva borra datos de US1, US3, US4 y US5 que existan.
- **US7 (P3)**: necesita los eventos de salud que registra US1 (T073, T074).

### Within Each User Story

- Las pruebas van primero y MUST fallar antes de su implementación (constitución, principio I).
- Dominio y validadores antes que repositorios; repositorios antes que orquestador y rutas; rutas antes que
  vistas y cliente.
- Cada tarea termina con tipos, linter y pruebas en verde.

### Parallel Opportunities

- Setup: T004, T005, T006, T007.
- Foundational: pruebas T008–T015 y T018 en paralelo; luego T023, T024, T026–T030 y T034 en paralelo.
- US1: pruebas de dominio T039–T045, de contrato T046–T049 y T054–T057 en paralelo; implementaciones de
  dominio T062–T067 y adaptadores T069–T072 y T079–T081 en paralelo.
- US3: T088–T090 y T092–T094. US5: T101–T104 y T109–T111.
- Con Foundational terminado, US1, US2, US4, US5, US6 pueden avanzar en paralelo en archivos distintos.

---

## Parallel Example: User Story 1

```bash
# Pruebas de dominio de US1 a la vez (deben fallar):
Task: "Prueba de validación de filtros en tests/unit/domain/filters.test.ts"
Task: "Prueba de fechas en tests/unit/domain/dates.test.ts"
Task: "Prueba de clasificación de inglés en tests/unit/domain/english-level.test.ts"
Task: "Prueba de normalización y deduplicación en tests/unit/domain/dedupe.test.ts"

# Adaptadores de portales públicos a la vez, cada uno contra sus fixtures:
Task: "Implementar src/adapters/portals/michael-page.ts"
Task: "Implementar src/adapters/portals/computrabajo.ts"
Task: "Implementar src/adapters/portals/hireline.ts"
Task: "Implementar src/adapters/portals/occ.ts"
```

---

## Implementation Strategy

### MVP First (User Stories 1 y 2)

1. Completar Phase 1: Setup.
2. Completar Phase 2: Foundational (bloquea todo).
3. Completar Phase 3 (US1) con los portales públicos y Phase 4 (US2).
4. **STOP and VALIDATE**: quickstart escenarios 1, 2, 4–7 y 16.
5. Desplegar para los primeros invitados.

### Incremental Delivery

1. MVP (US1 + US2) → búsquedas en portales públicos con historial.
2. US5 → LinkedIn, Indeed, ranking con la llave del usuario y conexión de Google Sheets.
3. US3 → exportación a Excel y Google Sheets.
4. US4 → elección de portales.
5. US6 y US7 → administración de usuarios y del catálogo.
6. Phase 10 → retención, despliegue y validación completa.

### Parallel Team Strategy

1. El equipo termina Setup y Foundational junto.
2. Luego: persona A con US1; persona B con US2 y US4; persona C con US5; persona D con US6 y US7; US3 cuando
   US1 haya guardado búsquedas.

---

## Notes

- [P] = archivos distintos y sin dependencias pendientes.
- La etiqueta [Story] liga cada tarea con su historia del spec.
- Verificar que cada prueba falle antes de implementar; ninguna prueba usa red real.
- Hacer commit al terminar cada tarea o grupo lógico, con el proyecto compilando y en verde.
- Los cuatro pendientes de research.md están dentro de tareas concretas: T049 y T072 (OCC, con navegador solo si hace falta), T104 (Indeed),
  T080–T081 (modelos y campos de ChatGPT y Gemini) y T082 (textos de consentimiento).
