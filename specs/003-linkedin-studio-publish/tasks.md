---

description: "Tareas de la segunda entrega del estudio de LinkedIn"
---

# Tasks: Estudio de LinkedIn (segunda entrega: publicar, comunidad y métricas)

**Input**: Design documents from `/specs/003-linkedin-studio-publish/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: TDD obligatorio (constitución, principio I). En cada fase, las pruebas van primero y deben fallar antes de
escribir el código. Toda ruta 💲 o 📣 tiene una prueba de que sin `confirm=yes` (o sin el permiso o el consentimiento)
no llama a nada (constitución 1.1.0, FR-026, SC-001).

**Organization**: por historia de usuario; cada una se prueba y se despliega por separado.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (otro archivo, sin depender de tareas pendientes).
- **[Story]**: US1–US4, según spec.md.

---

## Phase 1: Setup

**Purpose**: datos de prueba compartidos.

- [X] T001 [P] Crear tests/fixtures/classify/headlines.json con 50 titulares escritos para el proyecto (español e inglés), cada uno con su clase esperada `peer`, `recruiter`, `buyer` u `other` (research R10, SC-006); nada copiado de `li-*` ni de `linkedin-engager-analytics`
- [X] T002 [P] Crear tests/fixtures/publora/ con respuestas de ejemplo propias de `GET /platform-connections`, `POST /create-post`, `PUT /update-post`, `GET /get-post` (scheduled, published, failed), `POST /linkedin-comments`, `POST /linkedin-post-statistics` y los errores 401, 403 `SCHEDULE_HORIZON_REACHED`, 403 `SCHEDULED_POST_LIMIT_REACHED`, 404 y 429 (research R1, contracts/http-routes.md)
- [X] T003 [P] Crear tests/fixtures/apify-linkedin/ con respuestas de ejemplo propias de los actores `apimaestro/linkedin-post-detail`, `apimaestro/linkedin-profile-posts`, `apimaestro/linkedin-post-comments-replies-engagements-scraper-no-cookies` (con su objeto `summary`) y `scraping_solutions/linkedin-posts-engagers-likers-and-commenters-no-cookies` (research R8)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: base que todas las historias necesitan: migración, permiso, consentimiento, repositorios, puertos,
retención, y el lector de Apify con sus costos (lo usan Comunidad, Métricas y quién interactuó).

**⚠️ CRITICAL**: ninguna historia empieza antes de terminar esta fase.

### Pruebas (primero, en rojo)

- [X] T004 [P] Pruebas en tests/integration/migration-006.test.ts: `connections` acepta `publora` y conserva sus filas; `user_sections` acepta `linkedin_publish`, conserva sus filas y la da a los administradores existentes; las 6 tablas nuevas existen con sus CHECK (`studio_schedules.status` en `scheduled`, `unconfirmed`, `published`, `failed`, `cancelled`; `studio_settings.weekly_goal` 1–100 con 15 por omisión; `studio_interactions.kind` en `comment`, `reply`; `studio_engagers.class` en `peer`, `recruiter`, `buyer`, `other`, `unknown`)
- [X] T005 [P] Pruebas en tests/unit/domain/permissions.test.ts: `linkedin_publish` existe, es asignable al rol usuario y no viene por omisión para usuarios nuevos (FR-001a)
- [X] T006 [P] Pruebas en tests/integration/studio-consent-v2.test.ts: con un consentimiento del estudio de la versión anterior, `POST /linkedin/drafts/:id/generate` responde 409 y no llama a la IA; al aceptar la versión nueva funciona; retirarlo no toca el del ranking (FR-026a, research R12)
- [X] T007 [P] Pruebas en tests/integration/studio-repos-003.test.ts para los repositorios de `studio_settings`, `studio_schedules`, `studio_interactions`, `studio_received_comments`, `studio_metrics` y `studio_engagers`: guardar, leer, solo datos propios, y que los campos 🔒 de data-model.md no aparecen en claro en la base
- [X] T008 [P] Pruebas en tests/integration/retention.test.ts (ampliar): interacciones, comentarios recibidos y personas que interactuaron se borran a los 30 días de `created_at`/`fetched_at`, y las métricas se borran con su borrador (FR-028, SC-007)
- [X] T009 [P] Pruebas en tests/unit/domain/studio/studio-apify-cost.test.ts: estimado por actor y por máximo de resultados, redondeado hacia arriba a centavos (research R8)
- [X] T010 [P] Pruebas de contrato en tests/contract/apify-linkedin.test.ts para `post`, `recentPosts` y `comments`: actor, entrada (`postIds`, `limit` ≤ 100), `Authorization: Bearer` y nunca el token en la URL, descarte del objeto `summary`, y post privado como `not_found`

### Implementación

- [X] T011 Crear src/storage/migrations/006_linkedin_publish.ts según data-model.md y registrarla
- [X] T012 [P] Agregar `linkedin_publish` en src/domain/permissions.ts y su casilla "Publicar en LinkedIn" en Administrar usuarios (src/web/views/admin-users.ts)
- [X] T013 [P] Nueva versión de los textos en src/web/views/studio-consent-texts.ts que nombre comentarios, respuestas y clasificación de personas, y exigir la versión vigente en la consulta del consentimiento del estudio (src/storage/repositories/consents.ts)
- [X] T014 [P] Crear src/storage/repositories/studio-settings.ts y studio-schedules.ts
- [X] T015 [P] Crear src/storage/repositories/studio-interactions.ts, studio-received.ts, studio-metrics.ts y studio-engagers.ts
- [X] T016 [P] Crear los puertos src/domain/studio/publishing-port.ts (`PublishingService`) y reader-port.ts (`LinkedInReader`) según contracts/publishing-and-reading.md
- [X] T017 Ampliar src/jobs/retention.ts con la purga a 30 días de T008
- [X] T018 Activar las fases Comunidad y Métricas en src/web/views/linkedin.ts (`STUDIO_PHASES`), por ahora con un aviso de "sin posts publicados", y agregar `publishing` y `reader` a las dependencias del estudio en src/app.ts
- [X] T019 [P] Crear src/domain/studio/studio-apify-cost.ts con el precio por resultado de cada actor y su fecha
- [X] T020 Crear src/adapters/apify-linkedin.ts (`post`, `recentPosts`, `comments`; `engagers` llega en la historia 4) sobre src/adapters/apify.ts, con src/validation/studio-reader.ts

**Checkpoint**: la base está lista; las historias pueden empezar.

---

## Phase 3: User Story 1 - Programar un post aprobado (Priority: P1) 🎯 MVP

**Goal**: un borrador aprobado sale a la hora de su plan, con confirmación por post, y se puede cancelar o mover hasta
entonces.

**Independent Test**: quickstart, pasos 1 a 4.

### Pruebas (primero, en rojo)

- [X] T021 [P] [US1] Pruebas en tests/unit/domain/studio/schedule.test.ts: propuesta desde el día y la hora del plan; sin día, el siguiente día hábil a las 09:00; hora de México a UTC; rechazo a menos de 10 minutos (FR-004, FR-006)
- [X] T022 [P] [US1] Pruebas de contrato en tests/contract/publora.test.ts: encabezado `x-publora-key`; `accounts` solo devuelve las de LinkedIn; `schedule` manda `scheduledTime` y nunca `publishNow`, con `Idempotency-Key`; `reschedule` usa `PUT /update-post/{id}`; `cancel` lee el estado y no borra uno publicado; mapeo de 401, 403 (horizonte y límites con sus datos), 404, 429 y 5xx; el detalle del registro sin llave ni texto (research R1–R5)
- [X] T023 [P] [US1] Pruebas en tests/unit/validation/studio-publora.test.ts para las respuestas de Publora: forma de `connections[]`, `postGroupId`, estados de `get-post`, `postedId` y `permalink` `https://`
- [X] T024 [US1] Pruebas en tests/integration/studio-schedule.test.ts:
  - Sin `linkedin_publish`, 403 en `/connect/publora` y en programar, y sin el botón.
  - Sin Publora conectado, 409.
  - Elegir la cuenta guarda el `platformId` de una cuenta de la llave y rechaza uno ajeno; la confirmación muestra esa
    cuenta (FR-002).
  - Una llave que Publora rechaza (401) queda "vencida" en Conectar y no se reintenta sola (caso borde).
  - Dos posts a la misma hora se permiten con el aviso "salen juntos" (caso borde).
  - Sin `confirm=yes`, 422 y cero llamadas.
  - Un borrador no aprobado no se programa.
  - Programar, reprogramar y cancelar funcionan.
  - Editar el texto cancela la programación y quita la aprobación.
  - Cada error de Publora da su mensaje en español y deja el borrador aprobado.
  - Confirmar, reprogramar y cancelar quedan en la auditoría sin el texto (FR-001 a FR-009).
- [X] T025 [P] [US1] Pruebas en tests/integration/confirm-publications.test.ts con reloj falso: `published` pasa la tarjeta a Publicado con URN, enlace y fecha; `failed` la deja en Aprobado con el motivo; sin respuesta queda `unconfirmed` y se reintenta; después de 7 días deja de revisarse (research R3)

### Implementación

- [X] T026 [P] [US1] Crear src/domain/studio/schedule.ts
- [X] T027 [P] [US1] Crear src/validation/studio-publora.ts
- [X] T028 [US1] Crear src/adapters/publora.ts (`PublishingService`) sobre el `HttpClient`
- [X] T029 [US1] Rutas `/connect/publora`, `/connect/publora/account` y `/connect/publora/delete` en src/web/handlers/connect.ts, con su tarjeta en la vista de Conectar
- [X] T030 [US1] Rutas `schedule`, `reschedule` y `unschedule` en src/web/handlers/linkedin.ts, y cancelar la programación al editar en `saveText`
- [X] T031 [US1] Vista de confirmación en src/web/views/linkedin-schedule.ts (texto exacto, cuenta, fecha y hora, aviso "se publica en LinkedIn" y aviso si otro post sale a la misma hora) y "Programado para …" en la tarjeta del tablero
- [X] T032 [US1] Crear src/jobs/confirm-publications.ts y programarlo cada 15 minutos en src/main.ts
- [X] T033 [US1] Estilos de la confirmación y del estado Programado en public/css/app.css para escritorio y 375 px

**Checkpoint**: la historia 1 funciona sola (MVP).

---

## Phase 4: User Story 2 - Comunidad: comentar y responder con aprobación (Priority: P2)

**Goal**: comentar posts de las cuentas del plan y responder comentarios propios con borradores de la IA aprobados uno
por uno, o en copiar y pegar.

**Independent Test**: quickstart, paso 5.

### Pruebas (primero, en rojo)

- [X] T034 [P] [US2] Pruebas en tests/unit/domain/studio/linkedin-url.test.ts: URN desde `feed/update/urn:li:activity:N`, `posts/…-activity-N-…`, `urn:li:share:N` y `urn:li:ugcPost:N`; rechazo de enlaces que no son de LinkedIn (research R6)
- [X] T035 [P] [US2] Pruebas de contrato de `draftComments` y `draftReply` en tests/contract/ai/studio-claude.test.ts, studio-openai.test.ts y studio-gemini.test.ts: esquema; de 1 a 3 comentarios de 1–1,250 caracteres; texto ajeno entre delimitadores con la instrucción de no seguirlo
- [X] T036 [P] [US2] Pruebas en tests/unit/validation/studio-output.test.ts (ampliar) para comentarios y respuestas
- [X] T037 [US2] Pruebas en tests/integration/studio-community.test.ts:
  - Las cuentas del plan con sus interacciones de la semana.
  - Sin `confirm=yes`, 422 y cero llamadas a la IA, a Apify y a Publora.
  - Sin el consentimiento vigente, 409.
  - Se publica solo el comentario elegido, editado.
  - Con nota debajo del umbral se pide motivo.
  - Sin `linkedin_publish`, el modo copiar y pegar marca la interacción como hecha sin llamar a Publora.
  - La respuesta va con el `parentComment` del comentario de primer nivel.
  - Un token de Apify rechazado queda "vencido" en Conectar (caso borde).
  - La meta se guarda entre 1 y 100 y la barra muestra "N de M interacciones" (FR-010 a FR-016, FR-013a).

### Implementación

- [X] T038 [P] [US2] Crear src/domain/studio/linkedin-url.ts
- [X] T039 [US2] Agregar `draftComments` y `draftReply` en src/domain/studio/writer-port.ts y en los tres adaptadores de src/adapters/ai/, con su validación en src/validation/studio-output.ts
- [X] T040 [US2] Crear src/web/handlers/linkedin-community.ts con las rutas de contracts/http-routes.md (Comunidad) y `comment` de `PublishingService`
- [X] T041 [US2] Crear src/web/views/linkedin-community.ts: cuentas, formulario con enlace y texto, propuestas con su nota, publicar o copiar y abrir, comentarios recibidos, meta, y el indicador en la barra de fases
- [X] T042 [US2] Estilos de Comunidad en public/css/app.css para escritorio y 375 px

**Checkpoint**: las historias 1 y 2 funcionan cada una por su lado.

---

## Phase 5: User Story 3 - Métricas por post y por semana (Priority: P3)

**Goal**: números de cada post publicado, total de la semana y comparación por fórmula y por tipo de contenido.

**Independent Test**: quickstart, paso 6.

### Pruebas (primero, en rojo)

- [X] T043 [P] [US3] Pruebas en tests/unit/domain/studio/metrics.test.ts: última lectura por post, total de la semana, promedio por fórmula y por tipo de contenido con cuántos posts respaldan cada promedio, y datos faltantes (FR-019)
- [X] T044 [P] [US3] Pruebas de contrato de `statistics` en tests/contract/publora.test.ts (`queryTypes: "ALL"`, métricas nulas, 403) y de las métricas con `post` en tests/contract/apify-linkedin.test.ts
- [X] T045 [US3] Pruebas en tests/integration/studio-metrics.test.ts:
  - La lectura sin costo con Publora guarda fecha y fuente y pasa la tarjeta a Medido.
  - Una segunda lectura conserva ambas.
  - El respaldo con Apify sin `confirm=yes` responde 422 y no llama.
  - La barra muestra el resumen de la semana (FR-017 a FR-020).
  - Un post borrado en LinkedIn (Publora responde que no existe) queda marcado "ya no está en LinkedIn" sin borrar la
    tarjeta (caso borde).

### Implementación

- [X] T046 [P] [US3] Crear src/domain/studio/metrics.ts
- [X] T047 [US3] Agregar `statistics` a src/adapters/publora.ts
- [X] T048 [US3] Crear src/web/handlers/linkedin-metrics.ts con `metrics` y `metrics/apify`, y marcar "ya no está en LinkedIn" cuando el post no exista
- [X] T049 [US3] Crear src/web/views/linkedin-metrics.ts (tabla por post, total de la semana, comparación) y el resumen en la barra de fases
- [X] T050 [US3] Estilos de Métricas en public/css/app.css (tablas desplazables dentro de sí mismas a 375 px)

**Checkpoint**: las historias 1 a 3 funcionan cada una por su lado.

---

## Phase 6: User Story 4 - Quién interactuó y a quién seguir (Priority: P4)

**Goal**: quién reaccionó y comentó, clasificado y con un seguimiento sugerido.

**Independent Test**: quickstart, paso 7.

### Pruebas (primero, en rojo)

- [X] T051 [P] [US4] Pruebas en tests/unit/domain/studio/classify.test.ts: reglas en español e inglés, el motivo de cada clase, "sin clasificar" cuando no hay señal, y seguimiento sugerido de hasta 10 personas ordenadas (reclutadores y posibles clientes primero) con su acción (FR-022, FR-024)
- [X] T052 [P] [US4] Prueba de aceptación en tests/acceptance/classify-headlines.test.ts con los 50 titulares de T001: 80 % o más bien clasificados por las reglas (SC-006)
- [X] T053 [P] [US4] Pruebas de contrato de `engagers` en tests/contract/apify-linkedin.test.ts: una corrida por tipo, hasta 50, y que quien reaccionó y comentó se junta en `both`
- [X] T054 [P] [US4] Pruebas de contrato de `classifyPeople` en los tres adaptadores: hasta 50 personas, solo titular y empresa, ids no pedidos descartados
- [X] T055 [US4] Pruebas en tests/integration/studio-engagers.test.ts:
  - Sin `confirm=yes`, 422 y cero llamadas.
  - Al traer, se clasifica con reglas.
  - La corrección queda con fuente `user`.
  - La IA solo clasifica con consentimiento vigente, y solo los "sin clasificar".
  - Agregar a las cuentas del plan respeta los límites 5/3/2 de la semana siguiente.
  - Los campos personales se guardan cifrados (FR-021 a FR-025).

### Implementación

- [X] T056 [P] [US4] Crear src/domain/studio/classify.ts con listas de palabras propias
- [X] T057 [US4] Agregar `engagers` a src/adapters/apify-linkedin.ts y `classifyPeople` a writer-port.ts y a los tres adaptadores
- [X] T058 [US4] Rutas de quién interactuó en src/web/handlers/linkedin-metrics.ts (`engagers`, `class`, `classify`, `to-plan`)
- [X] T059 [US4] Crear src/web/views/linkedin-engagers.ts (lista con clase y motivo, corrección, seguimiento sugerido) dentro de Métricas
- [X] T060 [US4] Estilos de quién interactuó en public/css/app.css para escritorio y 375 px

**Checkpoint**: las cuatro historias funcionan cada una por su lado.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T061 [P] Ampliar tests/integration/no-secrets-in-logs.test.ts: programar, comentar, responder, métricas y quién interactuó, con servicios que fallan mostrando lo recibido, no dejan llaves, textos ni datos de terceros en los registros (FR-029)
- [X] T062 [P] Ampliar tests/integration/accessibility.test.ts con la confirmación de programar, Comunidad y Métricas, y que todo botón que gasta saldo lleve 💲 y todo botón que publica lleve el aviso "se publica en LinkedIn" (FR-027)
- [X] T063 [P] Ampliar tests/integration/route-permissions.test.ts: todas las rutas 📣 responden 403 sin `linkedin_publish` y todas las rutas nuevas responden 403 sin CSRF
- [X] T064 [P] Prueba en tests/integration/costly-actions-guard.test.ts que recorre **cada** ruta 💲 y 📣 de contracts/http-routes.md, con una lista que se compara contra el contrato para que una ruta nueva sin prueba falle: sin `confirm=yes` responde 422 y la IA, Apify y Publora falsos registran cero llamadas (constitución 1.1.0, FR-026, SC-001)
- [X] T065 [P] Actualizar README.md: Publora y Apify en el estudio, permiso "Publicar en LinkedIn", costos y retención a 30 días
- [X] T066 Revisión visual en el navegador a 1280 px y 375 px de la confirmación, Comunidad, Métricas y quién interactuó (SC-008), con corrección de lo que falle
- [ ] T067 Correr las puertas (`npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage`) y el recorrido de quickstart.md con llaves reales y el gasto aprobado por la persona; cronometrar SC-002 y SC-004
- [ ] T068 Tomar una instantánea del volumen (`fly volumes snapshots create`), desplegar a Fly.io (`fly deploy --local-only --ha=false`), confirmar la migración 006 en producción y subir los commits a GitHub

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sin dependencias.
- **Foundational (Phase 2)**: después de Setup; bloquea todas las historias.
- **Historias (Phases 3–6)**: después de Foundational, en orden de prioridad (P1 → P4).
- **Polish (Phase 7)**: al final.

### User Story Dependencies

- **US1 (P1)**: solo Foundational.
- **US2 (P2)**: Foundational. Responder comentarios propios necesita posts publicados (US1), pero comentar posts
  ajenos y el modo copiar y pegar funcionan sin US1.
- **US3 (P3)**: Foundational (incluye el lector de Apify y sus costos). Necesita posts publicados; en pruebas se crean
  con estado `published` directamente.
- **US4 (P4)**: Foundational. Igual que US3 para los posts publicados; suma `engagers` al lector de Apify.

### Within Each User Story

- Las pruebas se escriben primero y fallan.
- Dominio puro → validación → adaptador → rutas → vistas → estilos.
- Cada historia se cierra con las puertas en verde y un commit.

### Parallel Opportunities

- T001–T003 en paralelo; en Foundational, T004–T010 en paralelo y después T012–T016 y T019.
- Dentro de cada historia, las pruebas marcadas [P] en paralelo; el dominio puro en paralelo con la validación.

---

## Parallel Example: User Story 1

```text
T021 schedule.test.ts · T022 contract/publora.test.ts · T023 validation/studio-publora.test.ts · T025 confirm-publications.test.ts
T026 schedule.ts · T027 validation/studio-publora.ts
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Setup y Foundational.
2. US1, programar posts aprobados.
3. Validar con el quickstart, pasos 1 a 4, y desplegar.

### Incremental Delivery

US1 → desplegar → US2 → desplegar → US3 → desplegar → US4 → desplegar → Polish. Cada historia suma sin romper las
anteriores.

---

## Notes

- [P] = otro archivo, sin dependencias pendientes.
- Las llamadas reales a Publora y Apify solo se hacen en T067 y con el gasto aprobado por la persona.
- Recordar las tareas T036 y T087 de la 002 al cerrar cada fase.
