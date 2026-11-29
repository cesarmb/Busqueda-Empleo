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

- [ ] T001 Escribir una prueba que falle en tests/unit/client/script-paths.test.ts que exija que los scripts del navegador se sirvan desde `/static/js/client/` y que exista la salida `public/js/shared/`
- [ ] T002 Cambiar tsconfig.client.json a `rootDir: "src"` e `include` de `src/client/**` y `src/shared/**`; actualizar `PROGRESS_SCRIPT` en src/web/views/search.ts y el script de portales en src/web/views/portals.ts a `/static/js/client/…`
- [ ] T003 [P] Incluir `src/shared/**` en tsconfig.json y tsconfig.test.json, y `build-test/src/shared/**` en la cobertura de `test:coverage` en package.json
- [ ] T004 [P] Crear las carpetas src/shared/humanizer/, src/domain/studio/markdown/, tests/unit/shared/humanizer/, tests/unit/domain/studio/, tests/acceptance/ y tests/fixtures/humanizer/{es,en}/{human,ai}/

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: base que todas las historias usan: permiso, tablas cifradas, consentimiento por propósito, pantalla y
purga.

**⚠️ CRITICAL**: ninguna historia empieza antes de terminar esta fase.

### Pruebas (primero, en rojo)

- [ ] T005 [P] Prueba en tests/unit/domain/permissions.test.ts: `linkedin` está en `ALL_SECTIONS` y en el máximo de ambos roles, y `defaultSections` la incluye para cuentas nuevas
- [ ] T006 [P] Prueba en tests/integration/db.test.ts: la migración 005 reconstruye `user_sections` conservando todos los permisos, acepta `'linkedin'`, se la asigna solo a los administradores activos (FR-001a), agrega `purpose` a `cv_consents` con `'ranking'` en los existentes y crea las 4 tablas `studio_*`
- [ ] T007 [P] Prueba en tests/integration/consents-repo.test.ts: el consentimiento es vigente por `(usuario, proveedor, propósito)`; retirar el del estudio no toca el del ranking y viceversa (FR-015b)
- [ ] T008 [P] Prueba en tests/integration/studio-repos.test.ts: voces, historias, semanas y borradores se guardan cifrados (la columna no contiene el texto en claro), solo su dueño los lee y la eliminación definitiva los borra (FR-027)
- [ ] T009 [P] Prueba en tests/integration/retention.test.ts: la purga borra semanas y borradores no aprobados 90 días después del fin de su semana y conserva los aprobados, la voz y las historias (FR-027a)
- [ ] T010 [P] Prueba en tests/integration/studio-routes.test.ts: `GET /linkedin` responde 200 con las 5 fases (Comunidad y Métricas como "Próximamente") y el tablero de 6 columnas; sin sesión → 302; sin la sección → 403; un id de otra persona → 404
- [ ] T011 [P] Prueba en tests/integration/route-permissions.test.ts: todas las rutas de contracts/http-routes.md exigen la sección `linkedin` y CSRF en `POST`
- [ ] T012 [P] Prueba en tests/unit/domain/studio/week.test.ts: lunes de la semana en hora de México para cualquier fecha, fin de semana y semana anterior y siguiente

### Implementación

- [ ] T013 Agregar `linkedin` a `Section`, `ALL_SECTIONS` y el máximo de ambos roles en src/domain/permissions.ts y su etiqueta y ruta en `SECTION_LINKS` de src/web/views/layout.ts
- [ ] T014 Crear src/storage/migrations/005_linkedin_studio.ts (reconstrucción de `user_sections`, asignación a administradores activos, `purpose` en `cv_consents`, tablas `studio_voices`, `studio_stories`, `studio_weeks`, `studio_drafts` según data-model.md) y registrarla en src/storage/db.ts
- [ ] T015 Agregar el propósito a `grant`, `revoke` y `active` en src/storage/repositories/consents.ts, con `'ranking'` como valor de los usos existentes en src/web/handlers/cv.ts y src/jobs/rank-search.ts
- [ ] T016 [P] Crear src/storage/repositories/studio-voices.ts y studio-stories.ts con contenido cifrado por el `Cipher`
- [ ] T017 [P] Crear src/storage/repositories/studio-weeks.ts y studio-drafts.ts con contenido cifrado y `status`, `week_start`, `score_total`, `scores`, `approved_at` en claro
- [ ] T018 Agregar las 4 tablas a `PERSONAL_TABLES` en src/storage/repositories/users.ts
- [ ] T019 Extender `purgeExpired` en src/jobs/retention.ts con la regla de 90 días y sumar `studioWeeks` y `studioDrafts` al resultado
- [ ] T020 Crear src/domain/studio/week.ts (semana de lunes a domingo en hora de México, con `Clock` inyectado)
- [ ] T021 Crear src/web/views/linkedin.ts con la estructura de la pantalla: barra de 5 fases con indicadores, zona de la fase activa y tablero de 6 columnas; y src/web/handlers/linkedin.ts con `GET /linkedin` (`?fase=`, `?semana=`, `?borrador=`)
- [ ] T022 Conectar repositorios y rutas del estudio en src/app.ts
- [ ] T023 Agregar en public/css/app.css la base del estudio (rejilla de 2 columnas, pasos de fase, tablero con desplazamiento horizontal propio) con los tokens Retícula y reglas para menos de 720 px

**Checkpoint**: la sección aparece con su permiso, guarda datos cifrados y se purga; las historias pueden empezar.

---

## Phase 3: User Story 1 - Revisar un borrador con el humanizador (Priority: P1) 🎯 MVP

**Goal**: pegar cualquier texto y ver al instante la nota de 0 a 100, los 5 indicadores, el idioma y las marcas;
limpiar lo mecánico; aprobar (directo o con excepción) y copiar.

**Independent Test**: quickstart, pasos 2 y 3.

### Pruebas (primero, en rojo)

- [ ] T024 [P] [US1] Pruebas en tests/unit/shared/humanizer/checks.test.ts para Burstiness (frases de largo parejo contra variado), Specificity (números, fechas, nombres propios, siglas), Fingerprint (raya larga, raya media como separador, invisibles U+200B–U+200D, U+2060, U+FEFF, U+00AD; « » no cuenta en español) y Voice (primera persona, preguntas, contracciones solo en inglés)
- [ ] T025 [P] [US1] Pruebas en tests/unit/shared/humanizer/slop.test.ts: el léxico de español detecta "en el mundo actual", "sin lugar a dudas", "cabe destacar"; el de inglés, "delve", "game-changer", "in today's fast-paced world"; cada marca trae inicio, fin, motivo y sugerencia
- [ ] T026 [P] [US1] Pruebas en tests/unit/shared/humanizer/language.test.ts: detecta español, inglés y mixto (gana el de más palabras) con textos cortos y largos
- [ ] T027 [P] [US1] Pruebas en tests/unit/shared/humanizer/clean.test.ts: "Limpiar lo mecánico" quita invisibles, cambia rayas largas por puntuación normal y no cambia ninguna palabra (FR-024)
- [ ] T028 [P] [US1] Pruebas en tests/unit/shared/humanizer/score.test.ts: total ponderado (Slop 30, Specificity 20, Voice 20, Burstiness 15, Fingerprint 15); aprobable con total ≥ 70 y ningún indicador < 55; lista de faltantes; menos de 3 frases → "texto muy corto"; más de 3,000 caracteres → no aprobable con cuántos sobran
- [ ] T029 [P] [US1] Prueba de aceptación en tests/acceptance/humanizer-corpus.test.ts con los 20 textos de tests/fixtures/humanizer/: al menos 8 de 10 generados quedan bajo 70 y al menos 8 de 10 humanos en 70 o más (SC-002)
- [ ] T030 [P] [US1] Prueba de rendimiento en tests/unit/shared/humanizer/speed.test.ts: calificar 3,000 caracteres toma menos de 50 ms (holgura para SC-001)
- [ ] T031 [P] [US1] Pruebas en tests/unit/client/humanizer-live-model.test.ts y humanizer-live-dom.test.ts: segmentos del resaltado a partir de las marcas, retraso de 150 ms, cambio manual de idioma y pintado de nota, barras, faltantes y estado del botón Aprobar
- [ ] T032 [US1] Pruebas en tests/integration/studio-quality.test.ts: `POST /linkedin/calificar` devuelve el JSON del contrato sin llamar a la IA; pegar crea un borrador suelto en Calidad; `aprobar` recalcula en el servidor y responde 422 con los faltantes si no cumple (FR-025); `aprobar-excepcion` exige motivo de 5 a 200 caracteres y marca la tarjeta (FR-025a); `limpiar` guarda el texto limpio; editar un aprobado lo regresa a Calidad; nada se publica (FR-026)

### Corpus (necesita textos de la persona usuaria)

- [ ] T033 [US1] Armar tests/fixtures/humanizer/: 5 posts humanos en español y 5 en inglés (de la persona usuaria o con licencia que lo permita) y 5 y 5 generados por IA sin editar, con un README de la fuente de cada uno

### Implementación

- [ ] T034 [P] [US1] Crear src/shared/humanizer/lexicon-es.ts y lexicon-en.ts con criterio propio (R5)
- [ ] T035 [P] [US1] Crear src/shared/humanizer/language.ts
- [ ] T036 [US1] Crear src/shared/humanizer/checks.ts con los 5 calificadores (R4)
- [ ] T037 [US1] Crear src/shared/humanizer/clean.ts
- [ ] T038 [US1] Crear src/shared/humanizer/score.ts (total, aprobación, faltantes, límites de largo) y ajustar umbrales hasta que pase T029
- [ ] T039 [US1] Crear src/validation/studio-forms.ts para texto pegado, motivo de excepción y estado manual
- [ ] T040 [US1] Agregar a src/web/handlers/linkedin.ts las rutas `calificar`, `limpiar`, `aprobar`, `aprobar-excepcion`, `estado` y `borrar` y la creación del borrador suelto al pegar
- [ ] T041 [US1] Crear la vista del Centro de calidad en src/web/views/linkedin-quality.ts: editor con capa de resaltado, nota, 5 barras, idioma con selector, faltantes, Limpiar, Aprobar, Aprobar con excepción y Copiar
- [ ] T042 [US1] Crear src/client/humanizer-live-model.ts y humanizer-live.ts (calificación y resaltado en vivo con src/shared/humanizer y botón Copiar)
- [ ] T043 [US1] Estilos del Centro de calidad en public/css/app.css (resaltado, barras, nota, estados del botón) para escritorio y 375 px

**Checkpoint**: US1 funciona sola: pegar, calificar, limpiar, aprobar y copiar, sin IA y sin costo.

---

## Phase 4: User Story 2 - Escribir un post con fórmulas de gancho (Priority: P2)

**Goal**: de una idea o una tarjeta a 3 ganchos y un borrador en la voz de la persona, con vista previa de LinkedIn,
y enviarlo a Calidad.

**Independent Test**: quickstart, paso 5.

### Pruebas (primero, en rojo)

- [ ] T044 [P] [US2] Pruebas en tests/unit/domain/studio/hook-formulas.test.ts: hay 21 fórmulas con id F1–F21, nombre, propósito, plantilla, ejemplo en español, ejemplo en inglés y trampa; el archivo lleva la atribución MIT de `linkedin-marketing`
- [ ] T045 [P] [US2] Pruebas en tests/unit/domain/studio/preview.test.ts: corte de "…ver más" a 3 líneas o 210 caracteres respetando palabras, y conteo contra 3,000
- [ ] T046 [P] [US2] Pruebas en tests/unit/domain/studio/unsupported-facts.test.ts: marca números, porcentajes, montos y nombres propios del borrador que no están en idea, voz ni historias; no marca los que sí están (FR-016)
- [ ] T047 [P] [US2] Pruebas en tests/unit/validation/studio-output.test.ts: acepta exactamente 3 ganchos de 1–300 y un cuerpo de 1–2,700; rechaza el resto como `invalid_output`
- [ ] T048 [P] [US2] Pruebas de contrato en tests/contract/ai/studio-claude.test.ts, studio-openai.test.ts y studio-gemini.test.ts: `draftPost` arma la petición con esquema JSON, idioma, voz e historias y mapea los errores igual que el ranking, sin la llave ni el contenido en el detalle del registro
- [ ] T049 [US2] Pruebas en tests/integration/studio-create.test.ts: crear borrador suelto o desde tarjeta; `generar` sin consentimiento del estudio → 409 y cero llamadas; con el del ranking pero sin el del estudio → 409 y cero llamadas; con consentimiento → una llamada; ninguna otra ruta llama al `StudioWriter` falso; elegir otro gancho no llama a la IA; `a-calidad` mueve la tarjeta; sin IA conectada se puede escribir a mano (FR-014, FR-015, FR-015a, FR-017, FR-019)

### Implementación

- [ ] T050 [P] [US2] Crear src/domain/studio/hook-formulas.ts (F1–F20 adaptadas de `linkedin-marketing` con atribución y F21 propia; ejemplos propios en español e inglés)
- [ ] T051 [P] [US2] Crear src/domain/studio/preview.ts
- [ ] T052 [P] [US2] Crear src/domain/studio/unsupported-facts.ts
- [ ] T053 [US2] Crear el puerto en src/domain/studio/writer-port.ts y su validación en src/validation/studio-output.ts según contracts/studio-writer.md
- [ ] T054 [US2] Implementar `draftPost` en src/adapters/ai/claude.ts, openai.ts y gemini.ts con helpers compartidos en src/adapters/ai/common.ts (esquema, límite por llamada, reintentos de "no disponible")
- [ ] T055 [US2] Crear src/web/views/studio-consent-texts.ts con un texto por proveedor y su versión (qué se envía, para qué y quién paga) y las rutas `consentimiento` y `consentimiento/retirar`
- [ ] T056 [US2] Agregar a src/web/handlers/linkedin.ts las rutas `borradores`, `borradores/:id`, `borradores/:id/generar` y `borradores/:id/a-calidad`, guardando los datos sin respaldo en el borrador
- [ ] T057 [US2] Crear la vista de Creación en src/web/views/linkedin-create.ts: idea, selector de las 21 fórmulas (propósito, ejemplos y trampa), idioma, Generar, los 3 ganchos para elegir, editor y vista previa con "…ver más"; mostrar los datos sin respaldo en el Centro de calidad
- [ ] T058 [US2] Estilos de Creación en public/css/app.css (tarjetas de fórmulas y ganchos, vista previa tipo post) para escritorio y 375 px

**Checkpoint**: US1 y US2 funcionan; la IA solo se llama con "Generar" y consentimiento del estudio.

---

## Phase 5: User Story 3 - Planear la semana y seguirla en el tablero (Priority: P3)

**Goal**: plan de 7 días con 10 cuentas; cada día con post es una tarjeta que avanza por el tablero; importar y
exportar `plan.md`.

**Independent Test**: quickstart, paso 4.

### Pruebas (primero, en rojo)

- [ ] T059 [P] [US3] Pruebas en tests/unit/domain/studio/board.test.ts: columnas y transiciones de data-model.md, atraso de tarjetas cuyo día ya pasó, y alta, cambio o baja de tarjetas al cambiar un día del plan
- [ ] T060 [P] [US3] Pruebas en tests/unit/domain/studio/markdown/plan-md.test.ts: exportar y volver a importar conserva el 100 % de los campos (SC-005); un archivo con líneas desconocidas importa lo reconocido y lista lo ignorado
- [ ] T061 [P] [US3] Pruebas en tests/unit/validation/studio-plan.test.ts: día `post` con pilar, fórmula F1–F21, hora `HH:MM` e idioma; 10 cuentas en 5, 3 y 2; enlaces solo https
- [ ] T062 [US3] Pruebas en tests/integration/studio-plan.test.ts: guardar el plan crea una tarjeta por día con post; abrir una tarjeta lleva a Creación con fórmula e idioma; marcar Publicado y Medido a mano; importar y exportar `plan.md`; cambiar de semana

### Implementación

- [ ] T063 [P] [US3] Crear src/domain/studio/board.ts
- [ ] T064 [P] [US3] Crear src/domain/studio/markdown/plan-md.ts
- [ ] T065 [US3] Crear src/validation/studio-plan.ts
- [ ] T066 [US3] Agregar a src/web/handlers/linkedin.ts las rutas `plan`, `plan/importar` y `plan.md`
- [ ] T067 [US3] Crear la vista del plan semanal en src/web/views/linkedin-plan.ts (7 días, 10 cuentas en 3 grupos) y completar el tablero de src/web/views/linkedin.ts con tarjetas, atrasos y excepciones
- [ ] T068 [US3] Estilos del plan y del tablero en public/css/app.css para escritorio y 375 px

**Checkpoint**: US1, US2 y US3 funcionan y el tablero conecta las fases.

---

## Phase 6: User Story 4 - Perfil de voz y Story Bank (Priority: P4)

**Goal**: voz editable con `voice.md` de ida y vuelta; entrevista de una pregunta a la vez que guarda historias que los
borradores usan sin inventar datos.

**Independent Test**: quickstart, paso 6.

### Pruebas (primero, en rojo)

- [ ] T069 [P] [US4] Pruebas en tests/unit/domain/studio/markdown/voice-md.test.ts: ida y vuelta al 100 % (SC-005) y lista de lo ignorado
- [ ] T070 [P] [US4] Pruebas en tests/unit/validation/studio-voice.test.ts: límites de data-model.md para voz e historias
- [ ] T071 [P] [US4] Pruebas de contrato de `nextQuestion` en tests/contract/ai/studio-claude.test.ts, studio-openai.test.ts y studio-gemini.test.ts: tema válido, pregunta de 10–500, distinta de las últimas 5
- [ ] T072 [US4] Pruebas en tests/integration/studio-voice.test.ts: guardar, importar y exportar la voz; `entrevista` sin consentimiento del estudio → 409 y cero llamadas; con él → una llamada; guardar, editar y borrar historias; `generar` envía la voz y las historias al `StudioWriter` falso

### Implementación

- [ ] T073 [P] [US4] Crear src/domain/studio/markdown/voice-md.ts
- [ ] T074 [P] [US4] Crear src/validation/studio-voice.ts
- [ ] T075 [US4] Implementar `nextQuestion` en src/adapters/ai/claude.ts, openai.ts y gemini.ts
- [ ] T076 [US4] Agregar a src/web/handlers/linkedin.ts las rutas `voz`, `voz/importar`, `voz.md`, `entrevista`, `historias`, `historias/:id` y `historias/:id/borrar`, y pasar voz e historias a `draftPost`
- [ ] T077 [US4] Crear la vista de Estrategia en src/web/views/linkedin-strategy.ts (voz, entrevista y lista de historias, junto al plan)
- [ ] T078 [US4] Estilos de voz y entrevista en public/css/app.css para escritorio y 375 px

**Checkpoint**: las cuatro historias funcionan de forma independiente.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T079 [P] Prueba en tests/integration/no-secrets-in-logs.test.ts: generar, entrevistar, calificar y aprobar no dejan voz, historias, ideas, borradores ni llaves en los registros (FR-028)
- [ ] T080 [P] Prueba en tests/integration/accessibility.test.ts para la pantalla del estudio: un solo h1, etiquetas en todos los campos, foco visible, marcas del resaltado anunciadas y contraste de los nuevos colores
- [ ] T081 [P] Agregar a README.md la sección del estudio y la atribución de `linkedin-marketing` (MIT, autor y enlace a su licencia)
- [ ] T082 Revisión visual en el navegador a 1280 px y 375 px de las tres fases y el tablero (SC-006), con corrección de lo que falle
- [ ] T083 Correr las puertas (`npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage`) y el recorrido manual de quickstart.md
- [ ] T084 Desplegar a Fly.io (`fly deploy --local-only --ha=false`), confirmar la migración 005 en producción y subir los commits a GitHub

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
- Foundational: las pruebas T005–T012 entre sí; T016 y T017.
- US1: las pruebas T024–T031 entre sí; T034 y T035.
- US2: T044–T048 entre sí; T050–T052.
- US3: T059–T061; T063 y T064.
- US4: T069–T071; T073 y T074.

## Parallel Example: User Story 1

```text
Pruebas a la vez: T024 (checks), T025 (slop), T026 (language), T027 (clean), T028 (score), T030 (speed), T031 (client)
Implementación a la vez: T034 (léxicos) y T035 (idioma); después T036 → T037 → T038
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
