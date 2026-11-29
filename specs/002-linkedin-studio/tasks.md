# Tasks: Estudio de LinkedIn (primera entrega)

**Input**: Design documents from `/specs/002-linkedin-studio/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/http-routes.md, contracts/studio-writer.md,
quickstart.md

**Tests**: obligatorios (constitución I, TDD no negociable). En cada historia, las tareas de prueba van primero y se
ven fallar antes de la implementación que las hace pasar.

**Organization**: por historia de usuario, en orden de prioridad (P1 a P4); cada una se puede probar por separado.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin depender de tareas pendientes)
- **[Story]**: historia a la que pertenece (US1–US4)

## Path Conventions

Monolito de la 001: `src/` y `tests/` en la raíz de `job-search/`. Código compartido entre servidor y navegador en
`src/shared/`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: preparar la compilación del código compartido y la cobertura.

- [X] T001 Escribir una prueba que falle en tests/unit/client/script-paths.test.ts que exija que los scripts del navegador se sirvan desde `/static/js/client/` y que exista la salida `public/js/shared/`
- [X] T002 Cambiar tsconfig.client.json a `rootDir: "src"` e `include` de `src/client/**` y `src/shared/**`; actualizar `PROGRESS_SCRIPT` en src/web/views/search.ts y el script de portales en src/web/views/portals.ts a `/static/js/client/…`
- [X] T003 [P] Incluir `src/shared/**` en tsconfig.json y tsconfig.test.json, y `build-test/src/shared/**` en la cobertura de `test:coverage` en package.json
- [X] T004 [P] Crear las carpetas src/shared/humanizer/, src/domain/studio/markdown/, tests/unit/shared/humanizer/, tests/unit/domain/studio/, tests/acceptance/ y tests/fixtures/humanizer/{es,en}/{human,ai}/

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: base que todas las historias usan: permiso, tablas cifradas, consentimiento por propósito, pantalla y
purga.

**⚠️ CRITICAL**: ninguna historia empieza antes de terminar esta fase.

### Pruebas (primero, en rojo)

- [X] T005 [P] Prueba en tests/unit/domain/permissions.test.ts: `linkedin` está en `ALL_SECTIONS` y en el máximo de ambos roles, y `defaultSections` la incluye para cuentas nuevas
- [X] T006 [P] Prueba en tests/integration/db.test.ts: la migración 005 reconstruye `user_sections` conservando todos los permisos, acepta `'linkedin'`, se la asigna solo a los administradores activos (FR-001a), agrega `purpose` a `cv_consents` con `'ranking'` en los existentes y crea las 4 tablas `studio_*`
- [X] T007 [P] Prueba en tests/integration/consents-repo.test.ts: el consentimiento es vigente por `(usuario, proveedor, propósito)`; retirar el del estudio no toca el del ranking y viceversa (FR-015b)
- [X] T008 [P] Prueba en tests/integration/studio-repos.test.ts: voces, historias, semanas y borradores se guardan cifrados (la columna no contiene el texto en claro), solo su dueño los lee y la eliminación definitiva los borra (FR-027)
- [X] T009 [P] Prueba en tests/integration/retention.test.ts: la purga borra semanas y borradores no aprobados 90 días después del fin de su semana y conserva los aprobados, la voz y las historias (FR-027a)
- [X] T010 [P] Prueba en tests/integration/studio-routes.test.ts: `GET /linkedin` responde 200 con las 5 fases (Comunidad y Métricas como "Próximamente") y el tablero de 6 columnas; sin sesión → 302; sin la sección → 403; un id de otra persona → 404
- [X] T011 [P] Prueba en tests/integration/route-permissions.test.ts: todas las rutas de contracts/http-routes.md exigen la sección `linkedin` y CSRF en `POST`
- [X] T012 [P] Prueba en tests/unit/domain/studio/week.test.ts: lunes de la semana en hora de México para cualquier fecha, fin de semana y semana anterior y siguiente
- [X] T013 [P] Prueba en tests/integration/studio-consent.test.ts: aceptar y retirar el consentimiento del estudio no toca el del ranking y viceversa; la pantalla muestra el texto del proveedor preferido con su versión (FR-015a, FR-015b)

### Implementación

- [X] T014 Agregar `linkedin` a `Section`, `ALL_SECTIONS` y el máximo de ambos roles en src/domain/permissions.ts y su etiqueta y ruta en `SECTION_LINKS` de src/web/views/layout.ts
- [X] T015 Crear src/storage/migrations/005_linkedin_studio.ts (reconstrucción de `user_sections`, asignación a administradores activos, `purpose` en `cv_consents`, tablas `studio_voices`, `studio_stories`, `studio_weeks`, `studio_drafts` según data-model.md) y registrarla en src/storage/db.ts
- [X] T016 Agregar el propósito a `grant`, `revoke` y `active` en src/storage/repositories/consents.ts, con `'ranking'` como valor de los usos existentes en src/web/handlers/cv.ts y src/jobs/rank-search.ts
- [X] T017 [P] Crear src/storage/repositories/studio-voices.ts y studio-stories.ts con contenido cifrado por el `Cipher`
- [X] T018 [P] Crear src/storage/repositories/studio-weeks.ts y studio-drafts.ts con contenido cifrado y `status`, `week_start`, `score_total`, `scores`, `approved_at` en claro
- [X] T019 Agregar las 4 tablas a `PERSONAL_TABLES` en src/storage/repositories/users.ts
- [X] T020 Extender `purgeExpired` en src/jobs/retention.ts con la regla de 90 días y sumar `studioWeeks` y `studioDrafts` al resultado
- [X] T021 Crear src/web/views/studio-consent-texts.ts con un texto por proveedor y su versión (qué se envía, para qué y quién paga) y las rutas `POST /linkedin/consent` y `POST /linkedin/consent/revoke`
- [X] T022 Crear src/domain/studio/week.ts (semana de lunes a domingo en hora de México, con `Clock` inyectado)
- [X] T023 Crear src/web/views/linkedin.ts con la estructura de la pantalla: barra de 5 fases con indicadores (Estrategia: "plan listo · N cuentas"; Creación: "N borradores"; Calidad: "huella N"; Comunidad y Métricas: "Próximamente"), zona de la fase activa y tablero de 6 columnas; y src/web/handlers/linkedin.ts con `GET /linkedin` (`?phase=`, `?week=`, `?draft=`)
- [X] T024 Conectar repositorios y rutas del estudio en src/app.ts
- [X] T025 Agregar en public/css/app.css la base del estudio (rejilla de 2 columnas, pasos de fase, tablero con desplazamiento horizontal propio) con los tokens Retícula y reglas para menos de 720 px

**Checkpoint**: la sección aparece con su permiso, guarda datos cifrados y se purga; las historias pueden empezar.

---

## Phase 3: User Story 1 - Revisar un borrador con el humanizador (Priority: P1) 🎯 MVP

**Goal**: pegar cualquier texto y ver al instante la nota de 0 a 100, los 5 indicadores, el idioma y las marcas;
limpiar lo mecánico; aprobar (directo o con excepción) y copiar.

**Independent Test**: quickstart, pasos 2 y 3.

### Pruebas (primero, en rojo)

- [X] T026 [P] [US1] Pruebas en tests/unit/shared/humanizer/checks.test.ts para Burstiness (frases de largo parejo contra variado), Specificity (números, fechas, nombres propios, siglas), Fingerprint (raya larga, raya media como separador, invisibles U+200B–U+200D, U+2060, U+FEFF, U+00AD; « » no cuenta en español) y Voice (primera persona, preguntas, contracciones solo en inglés)
- [X] T027 [P] [US1] Pruebas en tests/unit/shared/humanizer/slop.test.ts: el léxico de español detecta "en el mundo actual", "sin lugar a dudas", "cabe destacar"; el de inglés, "delve", "game-changer", "in today's fast-paced world"; cada marca trae inicio, fin, motivo y sugerencia
- [X] T028 [P] [US1] Pruebas en tests/unit/shared/humanizer/language.test.ts: detecta español, inglés y mixto (gana el de más palabras) con textos cortos y largos
- [X] T029 [P] [US1] Pruebas en tests/unit/shared/humanizer/clean.test.ts: "Limpiar lo mecánico" quita invisibles, cambia rayas largas por puntuación normal y no cambia ninguna palabra (FR-024)
- [X] T030 [P] [US1] Pruebas en tests/unit/shared/humanizer/score.test.ts: total ponderado (Slop 30, Specificity 20, Voice 20, Burstiness 15, Fingerprint 15); aprobable con total ≥ 70 y ningún indicador < 55; lista de faltantes; menos de 3 frases → "texto muy corto"; más de 3,000 caracteres → no aprobable con cuántos sobran
- [X] T031 [P] [US1] Prueba de aceptación en tests/acceptance/humanizer-corpus.test.ts con los 20 textos de tests/fixtures/humanizer/: al menos 8 de 10 generados quedan bajo 70 y al menos 8 de 10 humanos en 70 o más (SC-002)
- [X] T032 [P] [US1] Prueba determinista en tests/unit/shared/humanizer/linear.test.ts: el número de pasos de cada calificador crece de forma lineal con el largo del texto (contador de pasos inyectado, sin reloj real; principio I)
- [X] T033 [P] [US1] Script `npm run bench` en scripts/bench-humanizer.ts que mide en tiempo real la calificación de 3,000 caracteres y falla si pasa de 50 ms (holgura para SC-001); no forma parte de `npm test`
- [X] T034 [P] [US1] Pruebas en tests/unit/client/humanizer-live-model.test.ts y humanizer-live-dom.test.ts: segmentos del resaltado a partir de las marcas, retraso de 150 ms, cambio manual de idioma y pintado de nota, barras, faltantes y estado del botón Aprobar
- [X] T035 [US1] Pruebas en tests/integration/studio-quality.test.ts: `POST /linkedin/score` devuelve el JSON del contrato sin llamar a la IA; `POST /linkedin/drafts` con `text` y `destination=quality` crea el borrador en Calidad ya calificado y `POST /linkedin/score` no guarda nada; `approve` recalcula en el servidor y responde 422 con los faltantes si no cumple (FR-025); `approve-exception` exige motivo de 5 a 200 caracteres y marca la tarjeta (FR-025a); `clean` guarda el texto limpio; editar un aprobado lo regresa a Calidad; nada se publica (FR-026)

### Corpus (necesita textos de la persona usuaria)

- [ ] T036 [US1] Armar tests/fixtures/humanizer/: 5 posts humanos en español y 5 en inglés (de la persona usuaria o con licencia que lo permita) y 5 y 5 generados por IA sin editar, con un README de la fuente de cada uno; 4 de ellos (1 humano y 1 de IA por idioma) se marcan como de comprobación y no se usan para ajustar umbrales

### Implementación

- [X] T037 [P] [US1] Crear src/shared/humanizer/lexicon-es.ts y lexicon-en.ts con criterio propio (R5)
- [X] T038 [P] [US1] Crear src/shared/humanizer/language.ts
- [X] T039 [US1] Crear src/shared/humanizer/checks.ts con los 5 calificadores (R4)
- [X] T040 [US1] Crear src/shared/humanizer/clean.ts
- [X] T041 [US1] Crear src/shared/humanizer/score.ts (total, aprobación, faltantes, límites de largo) y ajustar umbrales con los 16 textos de ajuste hasta que pase T031; al final, confirmar con los 4 de comprobación
- [X] T042 [US1] Crear src/validation/studio-forms.ts para texto pegado, motivo de excepción y estado manual
- [X] T043 [US1] Agregar a src/web/handlers/linkedin.ts las rutas `score`, `clean`, `approve`, `approve-exception`, `status` y `delete` y `POST /linkedin/drafts` con `destination=quality`
- [X] T044 [US1] Crear la vista del Centro de calidad en src/web/views/linkedin-quality.ts: editor con capa de resaltado, nota, 5 barras, idioma con selector, faltantes, Limpiar, Aprobar, Aprobar con excepción y Copiar
- [X] T045 [US1] Crear src/client/humanizer-live-model.ts y humanizer-live.ts (calificación y resaltado en vivo con src/shared/humanizer y botón Copiar)
- [X] T046 [US1] Estilos del Centro de calidad en public/css/app.css (resaltado, barras, nota, estados del botón) para escritorio y 375 px

**Checkpoint**: US1 funciona sola: pegar, calificar, limpiar, aprobar y copiar, sin IA y sin costo.

---

## Phase 4: User Story 2 - Escribir un post con fórmulas de gancho (Priority: P2)

**Goal**: de una idea o una tarjeta a 3 ganchos y un borrador en la voz de la persona, con vista previa de LinkedIn,
y enviarlo a Calidad.

**Independent Test**: quickstart, paso 5.

### Pruebas (primero, en rojo)

- [X] T047 [P] [US2] Cambio pedido el 2026-11-29: actualizar las pruebas de tests/unit/shared/humanizer/score.test.ts y tests/unit/client/humanizer-live-model.test.ts para que los 5 indicadores se llamen en español (Ritmo, Datos concretos, Frases de relleno, Huella tipográfica y Naturalidad) en la pantalla y en los faltantes
- [X] T048 [P] [US2] Pruebas en tests/unit/domain/studio/hook-formulas.test.ts: hay 21 fórmulas con id F1–F21, nombre, propósito, plantilla, ejemplo en español, ejemplo en inglés y trampa; el archivo lleva la atribución MIT de `linkedin-marketing`
- [X] T049 [P] [US2] Pruebas en tests/unit/domain/studio/preview.test.ts: corte de "…ver más" a 3 líneas o 210 caracteres respetando palabras, y conteo contra 3,000
- [X] T050 [P] [US2] Pruebas en tests/unit/domain/studio/unsupported-facts.test.ts: marca números, porcentajes, montos y nombres propios del borrador que no están en idea, voz ni historias; no marca los que sí están (FR-016)
- [X] T051 [P] [US2] Pruebas en tests/unit/validation/studio-output.test.ts: acepta exactamente 3 ganchos de 1–300 y un cuerpo de 1–2,700; rechaza el resto como `invalid_output`
- [X] T052 [P] [US2] Pruebas de contrato en tests/contract/ai/studio-claude.test.ts, studio-openai.test.ts y studio-gemini.test.ts: `draftPost` arma la petición con esquema JSON, idioma, voz e historias y mapea los errores igual que el ranking, sin la llave ni el contenido en el detalle del registro
- [X] T053 [US2] Pruebas en tests/integration/studio-create.test.ts: crear borrador suelto o desde tarjeta; `generate` sin consentimiento del estudio → 409 y cero llamadas; con el del ranking pero sin el del estudio → 409 y cero llamadas; con consentimiento → una llamada; ninguna otra ruta llama al `StudioWriter` falso; elegir otro gancho no llama a la IA; `to-quality` mueve la tarjeta; sin IA conectada se puede escribir a mano (FR-014, FR-015, FR-015a, FR-017, FR-019); con un `StudioWriter` falso que devuelve `no_credit`, `unavailable` e `invalid_output`, la idea, la fórmula y el texto quedan iguales, se muestra el mensaje del error y se puede reintentar

### Implementación

- [X] T054 [US2] Cambiar los nombres visibles de `PARTS` en src/shared/humanizer/score.ts a Ritmo, Datos concretos, Frases de relleno, Huella tipográfica y Naturalidad (las claves en código no cambian)
- [X] T055 [P] [US2] Crear src/domain/studio/hook-formulas.ts (F1–F20 adaptadas de `linkedin-marketing` con atribución y F21 propia; ejemplos propios en español e inglés)
- [X] T056 [P] [US2] Crear src/domain/studio/preview.ts
- [X] T057 [P] [US2] Crear src/domain/studio/unsupported-facts.ts
- [X] T058 [US2] Crear el puerto en src/domain/studio/writer-port.ts y su validación en src/validation/studio-output.ts según contracts/studio-writer.md
- [X] T059 [US2] Implementar `draftPost` en src/adapters/ai/claude.ts, openai.ts y gemini.ts con helpers compartidos en src/adapters/ai/common.ts (esquema, límite por llamada, reintentos de "no disponible")
- [X] T060 [US2] Agregar a src/web/handlers/linkedin.ts las rutas `drafts`, `drafts/:id`, `drafts/:id/generate` y `drafts/:id/to-quality`, guardando los datos sin respaldo en el borrador
- [X] T061 [US2] Crear la vista de Creación en src/web/views/linkedin-create.ts: idea, selector de las 21 fórmulas (propósito, ejemplos y trampa), idioma, Generar, los 3 ganchos para elegir, editor y vista previa con "…ver más"; mostrar los datos sin respaldo en el Centro de calidad
- [X] T062 [US2] Estilos de Creación en public/css/app.css (tarjetas de fórmulas y ganchos, vista previa tipo post) para escritorio y 375 px

**Checkpoint**: US1 y US2 funcionan; la IA solo se llama con "Generar" y consentimiento del estudio.

---

## Phase 5: User Story 3 - Planear la semana y seguirla en el tablero (Priority: P3)

**Goal**: plan de 7 días con 10 cuentas; cada día con post es una tarjeta que avanza por el tablero; importar y
exportar `plan.md`.

**Independent Test**: quickstart, paso 4.

### Pruebas (primero, en rojo)

- [X] T063 [P] [US3] Pruebas en tests/unit/domain/studio/board.test.ts: columnas y transiciones de data-model.md, atraso de tarjetas cuyo día ya pasó, y alta, cambio o baja de tarjetas al cambiar un día del plan
- [X] T064 [P] [US3] Pruebas en tests/unit/domain/studio/markdown/plan-md.test.ts: exportar y volver a importar conserva el 100 % de los campos (SC-005); un archivo con líneas desconocidas importa lo reconocido y lista lo ignorado
- [X] T065 [P] [US3] Pruebas en tests/unit/validation/studio-plan.test.ts: día `post` con pilar, fórmula F1–F21, hora `HH:MM` e idioma; 10 cuentas en 5, 3 y 2; enlaces solo https
- [X] T066 [US3] Pruebas en tests/integration/studio-plan.test.ts: guardar el plan crea una tarjeta por día con post; abrir una tarjeta lleva a Creación con fórmula e idioma; marcar Publicado y Medido a mano; importar y exportar `plan.md`; cambiar de semana

### Implementación

- [X] T067 [P] [US3] Crear src/domain/studio/board.ts
- [X] T068 [P] [US3] Crear src/domain/studio/markdown/plan-md.ts
- [X] T069 [US3] Crear src/validation/studio-plan.ts
- [X] T070 [US3] Agregar a src/web/handlers/linkedin.ts las rutas `plan`, `plan/import` y `plan.md`
- [X] T071 [US3] Crear la vista del plan semanal en src/web/views/linkedin-plan.ts (7 días, 10 cuentas en 3 grupos) y completar el tablero de src/web/views/linkedin.ts con tarjetas, atrasos y excepciones
- [X] T072 [US3] Estilos del plan y del tablero en public/css/app.css para escritorio y 375 px

**Checkpoint**: US1, US2 y US3 funcionan y el tablero conecta las fases.

---

## Phase 6: User Story 4 - Perfil de voz y Story Bank (Priority: P4)

**Goal**: voz editable con `voice.md` de ida y vuelta; entrevista de una pregunta a la vez que guarda historias que los
borradores usan sin inventar datos.

**Independent Test**: quickstart, paso 6.

### Pruebas (primero, en rojo)

- [ ] T073 [P] [US4] Pruebas en tests/unit/domain/studio/markdown/voice-md.test.ts: ida y vuelta al 100 % (SC-005) y lista de lo ignorado
- [ ] T074 [P] [US4] Pruebas en tests/unit/validation/studio-voice.test.ts: límites de data-model.md para voz e historias
- [ ] T075 [P] [US4] Pruebas de contrato de `nextQuestion` en tests/contract/ai/studio-claude.test.ts, studio-openai.test.ts y studio-gemini.test.ts: tema válido, pregunta de 10–500, distinta de las últimas 5
- [ ] T076 [US4] Pruebas en tests/integration/studio-voice.test.ts: guardar, importar y exportar la voz; `interview` sin consentimiento del estudio → 409 y cero llamadas; con él → una llamada; guardar, editar y borrar historias; `generate` envía la voz y las historias al `StudioWriter` falso; si la IA falla al pedir la siguiente pregunta, la pregunta anterior y la respuesta en curso no se pierden

### Implementación

- [ ] T077 [P] [US4] Crear src/domain/studio/markdown/voice-md.ts
- [ ] T078 [P] [US4] Crear src/validation/studio-voice.ts
- [ ] T079 [US4] Implementar `nextQuestion` en src/adapters/ai/claude.ts, openai.ts y gemini.ts
- [ ] T080 [US4] Agregar a src/web/handlers/linkedin.ts las rutas `voice`, `voice/import`, `voice.md`, `interview`, `stories`, `stories/:id` y `stories/:id/delete`, y pasar voz e historias a `draftPost`
- [ ] T081 [US4] Crear la vista de Estrategia en src/web/views/linkedin-strategy.ts (voz, entrevista y lista de historias, junto al plan)
- [ ] T082 [US4] Estilos de voz y entrevista en public/css/app.css para escritorio y 375 px

**Checkpoint**: las cuatro historias funcionan de forma independiente.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T083 [P] Prueba en tests/integration/no-secrets-in-logs.test.ts: generar, entrevistar, calificar y aprobar no dejan voz, historias, ideas, borradores ni llaves en los registros (FR-028)
- [ ] T084 [P] Prueba en tests/integration/accessibility.test.ts para la pantalla del estudio: un solo h1, etiquetas en todos los campos, foco visible, marcas del resaltado anunciadas y contraste de los nuevos colores
- [ ] T085 [P] Agregar a README.md la sección del estudio y la atribución de `linkedin-marketing` (MIT, autor y enlace a su licencia)
- [ ] T086 Revisión visual en el navegador a 1280 px y 375 px de las tres fases y el tablero (SC-006), con corrección de lo que falle
- [ ] T087 Correr las puertas (`npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage`) y el recorrido manual de quickstart.md; correr `npm run bench` (SC-001) y cronometrar de idea a borrador aprobado y copiado (SC-003, menos de 10 min)
- [ ] T088 Desplegar a Fly.io (`fly deploy --local-only --ha=false`), confirmar la migración 005 en producción y subir los commits a GitHub

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Fase 1)**: sin dependencias.
- **Foundational (Fase 2)**: depende del Setup; bloquea todas las historias.
- **US1 (Fase 3)**: depende de la Fase 2; es el MVP.
- **US2 (Fase 4)**: depende de la Fase 2. Usa el Centro de calidad de US1 para "Enviar a calidad", aunque se puede
  probar por su cuenta.
- **US3 (Fase 5)**: depende de la Fase 2. Sus tarjetas abren Creación (US2) cuando existe.
- **US4 (Fase 6)**: depende de la Fase 2 y amplía `draftPost` de US2 con voz e historias.
- **Polish (Fase 7)**: al final.

### Within Each User Story

- Las pruebas se escriben y se ven fallar antes de su implementación.
- Dominio puro, luego validación, luego adaptadores y repositorios, luego rutas, vistas y estilos.
- Commit pequeño al terminar cada tarea o grupo lógico, con el proyecto compilando y en verde.

### Parallel Opportunities

- Setup: T003 y T004.
- Foundational: las pruebas T005–T013 entre sí; T017 y T018.
- US1: las pruebas T026–T034 entre sí; T037 y T038.
- US2: T047 y T048–T052 entre sí; T055–T057.
- US3: T063–T065; T067 y T068.
- US4: T073–T075; T077 y T078.

## Parallel Example: User Story 1

```text
Pruebas a la vez: T026 (checks), T027 (slop), T028 (language), T029 (clean), T030 (score), T032 (linear), T033 (bench), T034 (client)
Implementación a la vez: T037 (léxicos) y T038 (idioma); después T039 → T040 → T041
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Fase 1 y Fase 2.
2. Fase 3 (US1): el humanizador ya sirve para revisar cualquier texto, sin costo.
3. **Detenerse y validar** con quickstart pasos 2 y 3; desplegar si va bien.

### Incremental Delivery

1. US1 → desplegar (humanizador).
2. US2 → desplegar (borradores con fórmulas).
3. US3 → desplegar (plan y tablero conectados).
4. US4 → desplegar (voz y Story Bank).

Cada entrega suma valor sin romper la anterior. La segunda entrega del producto (Comunidad con Apify, publicar con
Publora) y la tercera (Métricas, carruseles y reutilizar) quedan fuera de este archivo.
