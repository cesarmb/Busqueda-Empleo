---

description: "Tareas de OpenRouter como cuarto proveedor de IA"
---

# Tasks: OpenRouter como cuarto proveedor de IA

**Input**: Design documents from `/specs/004-openrouter-provider/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: TDD obligatorio (constitución, principio I). En cada fase, las pruebas van primero y deben fallar antes de
escribir el código. Ninguna ruta nueva gasta saldo. Las rutas 💲 existentes suman una prueba de que con OpenRouter y
sin `confirm=yes` no llega nada a `openrouter.ai` (constitución 1.1.0, SC-004).

**Organization**: por historia de usuario; cada una se prueba y se despliega por separado.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (otro archivo, sin depender de tareas pendientes).
- **[Story]**: US1–US4, según spec.md.

---

## Phase 1: Setup

**Purpose**: datos de prueba compartidos.

- [X] T001 [P] Crear tests/fixtures/openrouter/ con respuestas de ejemplo propias:
  - `GET /key` (200 y 401);
  - `GET /models/{author}/{slug}/endpoints`: un modelo que cumple (con `"file"` en `architecture.input_modalities` y
    `response_format` en `supported_parameters`), uno sin `"file"`, uno sin servidores con `response_format`, y 404;
  - `GET /endpoints/zdr`: entradas con y sin `safety_retention`, y 403;
  - `POST /chat/completions`: éxito por cada uno de los 6 esquemas, `message.refusal`, `finish_reason: "length"`,
    200 con `error` arriba, 200 con `choices[0].error`, y 400, 401, 402, 403 (moderación y presupuesto), 404, 408,
    429, 502 y 503.
  Basadas en research R5 y R7 y en contracts/openrouter-adapter.md.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: el proveedor existe en el dominio y en la base de datos, y las llamadas llevan `AiCredential`. Bloquea
todas las historias.

### Pruebas (primero, en rojo)

- [X] T002 [P] Prueba unitaria en tests/unit/domain/ranking-provider.test.ts:
  - `AI_PROVIDERS` incluye `openrouter`, con el nombre "OpenRouter";
  - `isAiProvider("openrouter")` devuelve true;
  - `providerList()` devuelve "Claude (Anthropic), ChatGPT (OpenAI), Gemini (Google) u OpenRouter" a partir de
    `AI_PROVIDER_NAMES` (research R10);
  - `rankingErrorMessage("openrouter", "model_unavailable")` dice que la persona lo cambia en Conectar (FR-014).
- [X] T003 [P] Prueba unitaria en tests/unit/validation/openrouter.test.ts de `validateOpenRouterModel`:
  - acepta `autor/modelo` y `autor/modelo:variante`;
  - limpia espacios;
  - rechaza vacío, sin `/`, con mayúsculas, caracteres fuera de `[a-z0-9._-]`, más de 100 caracteres y todo lo que
    termina en `:free` (con el resultado `free`) (research R5, FR-005).
- [X] T004 Prueba de integración en tests/integration/migration-007.test.ts. Con una base en la 006, con conexiones de
  los tres proveedores, consentimientos `ranking` y `studio`, y búsquedas con vacantes y resultados, se migra a la 007
  y se comprueba que:
  - todas las filas siguen y las vacantes y resultados no se borraron en cascada (SC-007);
  - se puede insertar `ai_openrouter` con `model`, `cv_consents.provider = 'openrouter'` y
    `search_jobs.ranking_provider = 'openrouter'`;
  - `PRAGMA foreign_keys` vuelve a ON;
  - `PRAGMA foreign_key_check` queda vacío (data-model).
- [X] T005 [P] Prueba de integración en tests/integration/connections-repo.test.ts:
  - `saveAiKey("openrouter", key, model)` guarda el modelo y sin modelo lanza error;
  - `setModel` cambia solo el modelo y devuelve false sin conexión;
  - `list` muestra `model`;
  - `preferredAi` devuelve `{ provider, credential: { apiKey, model } }`;
  - `remove` borra llave y modelo (data-model).

### Implementación

- [X] T006 Agregar `openrouter`, `AiCredential`, `ModelCatalog`, `ModelCheck` y `providerList()` en
  src/domain/ranking-provider.ts, y el mensaje de `model_unavailable` para OpenRouter (T002).
- [X] T007 [P] Crear src/validation/openrouter.ts con `validateOpenRouterModel` (T003).
- [X] T008 Agregar la opción `foreignKeysOff` por migración en src/storage/db.ts: `PRAGMA foreign_keys = OFF` antes
  del `BEGIN`, `foreign_key_check` antes del `COMMIT` (si algo queda roto, deshace todo) y `ON` al final, aunque falle.
- [X] T009 Crear src/storage/migrations/007_openrouter.ts y registrarla en src/storage/db.ts con `foreignKeysOff`.
  Reconstruye `connections` (suma `ai_openrouter` y `model TEXT`), `cv_consents` y `search_jobs`, y recrea sus
  índices (T004).
- [X] T010 Actualizar src/storage/repositories/connections.ts: `ai_openrouter`, `model`, `setModel` y `preferredAi` con
  `credential` (T005).
- [X] T011 Cambiar la firma de `RankingProvider` y `StudioWriter` (src/domain/ranking-provider.ts y
  src/domain/studio/writer-port.ts) para que reciban `credential: AiCredential`, y adaptar a ella
  src/adapters/ai/claude.ts, openai.ts y gemini.ts (ignoran `model`). Las pruebas de contrato de tests/contract/ai/ se
  ajustan a la firma sin cambiar lo que comprueban.
- [X] T012 Pasar `credential` desde `preferredAi()` en src/jobs/rank-search.ts, src/web/handlers/connect.ts,
  linkedin.ts, linkedin-community.ts y linkedin-metrics.ts, y ajustar los proveedores falsos de las pruebas de
  integración. La suite completa queda en verde (depende de T010 y T011).
- [X] T013 [P] Hacer que `httpErrorDetail` en src/adapters/ai/common.ts acepte `error.code` numérico y
  `error.metadata.error_type`, con su prueba en el archivo nuevo tests/unit/adapters/ai-common.test.ts (FR-019).

**Checkpoint**: el proveedor existe en el dominio y en la base, sin adaptador todavía; la suite pasa.

---

## Phase 3: User Story 1 - Conectar OpenRouter con un modelo elegido (Priority: P1) 🎯 MVP

**Goal**: la persona conecta su llave y su modelo, y el portal los valida sin gastar.

**Independent Test**: conectar con un modelo que cumple y ver "Conectado" con el modelo; intentarlo con `:free`, con
uno inexistente, con uno sin lectura de PDF y con uno sin servidores privados, y ver su mensaje sin que se guarde nada.

### Pruebas (primero, en rojo)

- [X] T014 [P] [US1] Prueba de contrato en tests/contract/ai/openrouter-catalog.test.ts:
  - `validateKey` usa `GET /key` y solo responde true con 200;
  - `checkModel` da `ok`, `not_found`, `no_file_input`, `no_private_endpoint` (sin `response_format`, y también
    cuando todos los servidores que cumplen tienen `safety_retention`) y `unavailable` (red o 5xx);
  - con `GET /endpoints/zdr` en 401 o 403 da `privacy_unverifiable`, nunca `ok`;
  - un modelo escrito con mayúsculas y espacios se consulta en minúsculas y sin espacios;
  - el sufijo `:variante` se quita en la ruta;
  - ninguna llamada es a `/chat/completions` (contracts/openrouter-adapter.md).
- [X] T015 [P] [US1] Prueba de integración en tests/integration/connect-routes.test.ts con `FakeHttpClient`:
  - `POST /connect/ai/openrouter` con un modelo que cumple: 303, llave cifrada y modelo guardado;
  - con llave rechazada, `:free`, formato inválido, inexistente, sin PDF, sin servidores privados o con la privacidad
    sin confirmar: 422 con el mensaje exacto de contracts/http-routes.md y nada guardado;
  - `POST /connect/ai/openrouter/model` llega a su propio handler y no al de `/connect/ai/:provider`, y la prueba de
    permisos (route-permissions.test.ts) la incluye;
  - con red caída: 503;
  - `POST /connect/ai/openrouter/model` cambia solo el modelo con la misma validación, y da 409 sin conexión;
  - desconectar borra todo (US1, escenarios 1 a 7);
  - ninguna llamada es a `/chat/completions`.
- [X] T016 [P] [US1] Prueba de la pantalla de Conectar en tests/integration/connect-routes.test.ts (`GET /connect`,
  donde ya se prueban las otras tarjetas):
  - la tarjeta "OpenRouter" tiene los campos de llave y modelo con etiqueta;
  - conectada, muestra el modelo y la forma de cambiarlo;
  - la guía de OpenRouter tiene los pasos de FR-015;
  - nada en inglés visible.

### Implementación

- [X] T017 [US1] Crear src/adapters/ai/openrouter.ts con `validateKey` y `checkModel`, la caché de 1 hora de
  `GET /endpoints/zdr` con reloj inyectado, y validadores a mano de las respuestas (T014).
- [X] T018 [US1] Agregar en src/web/handlers/connect.ts `openrouter` en `POST /connect/ai/:provider` (con `model` y
  `checkModel`) y la ruta `POST /connect/ai/openrouter/model`, registrada antes de `/connect/ai/:provider` como
  `/connect/ai/preferred`. Agregar la ruta en
  specs/001-job-search-portal/contracts/http-routes.md para que la prueba de permisos la incluya (T015).
- [X] T019 [P] [US1] Agregar la tarjeta y el campo de modelo en src/web/views/connect.ts, la guía en
  src/web/views/guides.ts y los estilos que falten en public/css/app.css (T016).
- [X] T020 [US1] Cablear `createOpenRouterProvider({ http, siteUrl: config.publicBaseUrl, report })` en src/app.ts.

**Checkpoint**: OpenRouter se conecta y se valida; todavía no rankea ni redacta.

---

## Phase 4: User Story 2 - Rankear vacantes contra el CV con OpenRouter (Priority: P1)

**Goal**: el ranking funciona con el modelo de la persona, con privacidad estricta y lectura propia del PDF.

**Independent Test**: con OpenRouter conectado y el consentimiento aceptado, una búsqueda con ranking da puntajes; sin
consentimiento no se envía nada.

### Pruebas (primero, en rojo)

- [X] T021 [P] [US2] Prueba de contrato en tests/contract/ai/openrouter.test.ts (`rank`). El cuerpo exacto lleva:
  - `model` de la credencial;
  - la parte `file` con el PDF en base64 y la parte `text`;
  - `response_format` estricto con `PORTABLE_RANKING_SCHEMA`;
  - `provider` con `zdr: true`, `data_collection: "deny"`, `require_parameters: true` y `only`, siempre, desde la
    lista ZDR;
  - `plugins` con `file-parser` y `engine: "native"`;
  - los encabezados `http-referer` y `x-openrouter-title`;
  - nunca `stream` ni `response-healing`.
  Además:
  - un éxito da los rankings;
  - sin `model`, con una lista ZDR vacía para el modelo o con la lista en 401 o 403, da `model_unavailable` sin
    llamar a `/chat/completions`; con la lista en 5xx da `unavailable`, también sin llamar;
  - cada error de research R7, incluidos los de dentro de un 200, da su error (SC-002, SC-006).
- [X] T022 [P] [US2] Prueba de integración en tests/integration/ranking-openrouter.test.ts (el ranking de punta a punta con el adaptador real) y tests/integration/connect-routes.test.ts (elegir OpenRouter para rankear):
  - con OpenRouter preferido y el consentimiento del CV aceptado, una búsqueda de 50 vacantes termina con todas
    puntuadas (SC-005);
  - sin consentimiento se le pide aceptarlo y no hay petición;
  - un 402 deja la búsqueda con el mensaje de "sin saldo";
  - `GET /connect` y `GET /search` ofrecen OpenRouter como opción al elegir con qué IA rankear, y la búsqueda guarda
    `ranking_provider = 'openrouter'`.
- [X] T023 [P] [US2] Prueba de integración en tests/integration/cv-routes.test.ts: el consentimiento de OpenRouter para
  el CV tiene su versión `2026-11-30.1`; el texto dice que reenvía al proveedor del modelo y que el portal exige no
  guardar ni entrenar (FR-011, research R9).

### Implementación

- [X] T024 [US2] Implementar `rank` y la lectura común de respuestas (pasos 1 a 5 de contracts/openrouter-adapter.md)
  en src/adapters/ai/openrouter.ts (T021).
- [X] T025 [P] [US2] Agregar la entrada `openrouter` en src/web/views/consent-texts.ts y registrar OpenRouter como
  proveedor del ranking en src/app.ts; Conectar y Buscar ya lo ofrecen desde la lista de proveedores. El aviso fijo de
  src/web/views/search.ts se cambia en T033 (US4) (T022, T023).

**Checkpoint**: el ranking con OpenRouter funciona de punta a punta con servicios falsos.

---

## Phase 5: User Story 3 - Usar OpenRouter en el estudio de LinkedIn (Priority: P2)

**Goal**: las cinco tareas de IA del estudio funcionan con OpenRouter.

**Independent Test**: con OpenRouter como única IA, se generan un borrador y una propuesta de comentario; sin
`confirm=yes` no hay llamada.

### Pruebas (primero, en rojo)

- [X] T026 [P] [US3] Prueba de contrato en tests/contract/ai/studio-openrouter.test.ts para `draftPost`, `nextQuestion`,
  `draftComments`, `draftReply` y `classifyPeople`, con los casos compartidos de tests/contract/ai/studio-fixtures.ts:
  - el cuerpo lleva el esquema y el nombre de la tabla del contrato;
  - el `provider` es estricto y no hay `plugins`;
  - el texto ajeno va delimitado;
  - la salida pasa los mismos validadores que con los otros proveedores (FR-010).
- [X] T027 [P] [US3] Ampliar tests/integration/costly-actions-guard.test.ts con un caso con OpenRouter como única IA
  (`EXTERNAL` suma `openrouter.ai`): cada ruta 💲 sin `confirm=yes` responde 422 y no hace ninguna petición (SC-004).
- [X] T028 [P] [US3] Prueba de integración en tests/integration/studio-consent.test.ts: el consentimiento del estudio
  para OpenRouter existe con su versión y, sin él, las rutas del estudio no llaman a OpenRouter (FR-011).

### Implementación

- [X] T029 [US3] Implementar los cinco métodos del estudio en src/adapters/ai/openrouter.ts con la lectura común de
  T024 (T026).
- [X] T030 [P] [US3] Agregar la entrada `openrouter` en src/web/views/studio-consent-texts.ts (T028).

**Checkpoint**: el estudio funciona con OpenRouter.

---

## Phase 6: User Story 4 - Mensajes que nombran a los proveedores (Priority: P3)

**Goal**: los avisos salen de la lista de proveedores e incluyen a OpenRouter.

**Independent Test**: sin ninguna IA conectada, cada aviso nombra a los cuatro proveedores.

- [X] T031 [P] [US4] Prueba en tests/integration/provider-mentions.test.ts. Sin IA conectada, se revisan
  `/search`, `/linkedin?phase=creation`, `phase=community` y `phase=metrics` y las respuestas 409 de las rutas del
  estudio:
  - todos los avisos contienen el texto de `providerList()`;
  - ningún archivo de src/web contiene la frase fija "Claude, ChatGPT o Gemini" (FR-016).
- [X] T032 [US4] Reemplazar los textos fijos en src/web/handlers/linkedin.ts, linkedin-community.ts,
  linkedin-metrics.ts y connect.ts, y en src/web/views/linkedin.ts y search.ts, por `providerList()` (T031).

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T033 [P] Ampliar tests/integration/accessibility.test.ts con Conectar con OpenRouter conectado y sin conectar,
  y con la guía (FR-017).
- [X] T034 [P] Prueba en tests/integration/no-secrets-in-logs.test.ts: un error de OpenRouter deja en el
  registro el estado y `error_type`, sin la llave ni el contenido enviado (FR-019).
- [X] T035 [P] Actualizar README.md con OpenRouter, su privacidad estricta y su guía.
- [X] T036 Correr las puertas de calidad (tipos, Biome, toda la suite, cobertura de 90 % o más en src/domain y
  src/shared), revisar el diseño en escritorio y celular (zz-*.html en el panel del navegador) y desplegar: snapshot
  del volumen antes de la migración 007, `fly deploy` y revisión de salud.
- [ ] T037 T-real (quickstart, sección "Con la cuenta real"). Requiere que la persona escriba su llave en Conectar y
  apruebe el gasto:
  - conectar un modelo que cumple y otro que no;
  - rankear una búsqueda chica;
  - pedir un borrador del estudio.
  Ahí se verifica lo marcado en research R3, R4 y R7, y se mide SC-001 (conectar en menos de 5 minutos).

---

## Dependencies & Execution Order

- Setup (T001) → Foundational (T002–T013) → historias.
- Dentro de Foundational:
  - T006 va antes de T010 y T011;
  - T008 va antes de T009;
  - T011 depende de T006; T012 depende de T010 y T011.
- US1 (T014–T020) va primero; US2 y US3 usan el adaptador de T017.
- US2 (T021–T025) y US3 (T026–T030) pueden ir en paralelo una vez hecho T024, porque T029 reutiliza la lectura común.
- US4 (T031–T032) es independiente después de T006.
- Polish va al final; T037 va después del despliegue.

## Parallel Example: User Story 1

```text
T014 (contrato del catálogo) ‖ T015 (rutas de Conectar) ‖ T016 (vista de Conectar)
luego T017 → T018 → T020, con T019 en paralelo a T018
```

## Implementation Strategy

1. **MVP**: Setup, Foundational y US1. OpenRouter se conecta y se valida; se puede desplegar sin riesgo, porque no
   gasta.
2. **US2**: ranking. Es la entrega con más valor; desplegar y probar con datos falsos.
3. **US3**: estudio.
4. **US4 y Polish**, despliegue y T-real con la cuenta de la persona.

## Notes

- Tras la migración 007, nunca un `DROP TABLE` con `foreign_keys = ON` en tablas con hijos.
- Ningún dato real ni llave en fixtures; las respuestas de ejemplo son propias.
- Marcar cada tarea `[X]` al terminarla.
