---

description: "Tareas de Google Empleos como séptimo portal"
---

# Tasks: Google Empleos como séptimo portal

**Input**: Design documents from `/specs/005-google-jobs-portal/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: TDD obligatorio (constitución, principio I). En cada fase, las pruebas van primero y deben fallar antes de
escribir el código. Ningún gasto de Apify ocurre sin que la persona lance la búsqueda con el portal elegido, y una prueba
lo cubre.

**Organization**: por historia de usuario.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (otro archivo, sin depender de tareas pendientes).
- **[Story]**: US1–US3, según spec.md.

---

## Phase 1: Setup

- [X] T001 [P] Crear tests/fixtures/google-jobs/ con respuestas de ejemplo propias del dataset de
  `crw/google-jobs-scraper`, armadas a partir de la forma de la prueba del 2026-12-03 y sin datos reales de nadie
  (research R2):
  - `items-cdmx.json`: vacantes con `via` "a través de JobLeads", "a través de LinkedIn" y "a través de Indeed".
    - Algunas con `applyLink` de su bolsa y otras con `applyLink: []`.
    - Una repetida con otra empresa en mayúsculas, para los duplicados.
    - Una de "hace 10 días", una con sueldo "De $600 k a $900 k por año" y una con sueldo en USD por hora.
  - `items-remoto.json`: vacantes remotas, una de ellas repetida con `items-cdmx.json`.
  - Las respuestas de Apify de arranque, estado y dataset, en la forma que ya usan tests/fixtures/apify/.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: el portal existe en el dominio y en la base, las vacantes pueden guardar bolsa y enlace de respaldo, y el
piso salarial entiende los sueldos anuales.

### Pruebas (primero, en rojo)

- [X] T002 [P] Prueba de integración en tests/integration/migration-008.test.ts. Con una base en la 007, con
  selecciones de portales de dos personas, eventos de salud de portales y vacantes, migra a la 008 y comprueba:
  - todas las filas siguen (SC-006);
  - existe `google_jobs` con `name` "Google Empleos", `active` 1, `requires_connection` 'apify' y
    `selected_by_default` 0;
  - los seis portales anteriores tienen `selected_by_default` 1 y conservan su `active`;
  - `vacancies` acepta `via` y `fallback_link` (NULL por omisión);
  - `PRAGMA foreign_keys` vuelve a ON y `foreign_key_check` queda vacío (data-model).
- [X] T003 [P] Prueba unitaria en tests/unit/domain/salary.test.ts: `meetsSalaryFloor`
  - con "De $600 k a $900 k por año": piso 70,000 pasa y piso 80,000 no;
  - con "$1.1 M a $2.2 M por año" y piso 150,000: pasa;
  - "USD por hora" sigue sin poder compararse y se conserva;
  - los sueldos mensuales de hoy no cambian (research R4).
- [X] T004 [P] Prueba unitaria en tests/unit/domain/dedupe.test.ts: al juntar una vacante de Google Empleos con su
  duplicada de LinkedIn, se conservan ambos portales y el primer `via` y `fallbackLink` no nulos.
- [X] T005 [P] Prueba de integración en tests/integration/users-repo.test.ts: una cuenta nueva recibe los portales
  activos con `selected_by_default = 1` y no recibe `google_jobs` (clarificación 3).

### Implementación

- [X] T006 Agregar `google_jobs` a `PortalId` y `PORTAL_IDS`, y `via` y `fallbackLink` (`string | null`) a `Vacancy`, en
  src/domain/vacancy.ts. En `RawVacancy` (src/adapters/portals/types.ts) van como opcionales. Agregar "Google Empleos" a
  `PORTAL_NAMES` en src/web/views/search.ts.
- [X] T007 Crear src/storage/migrations/008_google_jobs.ts y registrarla en
  src/storage/db.ts con `foreignKeysOff`. Reconstruye `portals` con `selected_by_default INTEGER NOT NULL DEFAULT 1
  CHECK (selected_by_default IN (0, 1))`, inserta `google_jobs` y agrega `vacancies.via` y `vacancies.fallback_link`
  (T002). Actualizar las pruebas que esperan seis portales (tests/integration/db.test.ts, "siembra los seis
  portales…") para que esperen siete, con Google Empleos sin elegir de inicio.
- [X] T008 [P] Ampliar `meetsSalaryFloor` en src/domain/salary.ts para sueldos anuales en pesos con "k" y "M" (T003).
- [X] T009 [P] Conservar `via` y `fallbackLink` al juntar duplicados en src/domain/dedupe.ts (T004).
- [X] T010 Guardar y leer `via` y `fallbackLink` en src/storage/repositories/vacancies.ts. En
  src/storage/repositories/users.ts, una cuenta nueva solo recibe los portales con `selected_by_default = 1`. En
  src/storage/repositories/portals.ts, `google_jobs` va al final del orden. En `accept()` de src/jobs/run-search.ts,
  copiar `raw.via` y `raw.fallbackLink` a la vacante (null si faltan), para que no se pierdan al guardar (T005, T021).

**Checkpoint**: el portal existe en la base sin adaptador; la suite pasa.

---

## Phase 3: User Story 1 - Buscar también en Google Empleos (Priority: P1) 🎯 MVP

**Goal**: con Apify y Google Empleos elegido, la búsqueda trae sus vacantes con la bolsa de origen y los enlaces.

**Independent Test**: con solo Google Empleos elegido, "java" en CDMX trae vacantes "vía JobLeads" con su enlace o
"buscar en Google".

### Pruebas (primero, en rojo)

- [X] T011 [P] [US1] Prueba de contrato en tests/contract/portals/google-jobs.test.ts
  (contracts/google-jobs-adapter.md):
  - Entrada al actor por plan:
    - presencial/híbrido con la ubicación;
    - remoto con "<tema> remoto" en "México";
    - siempre `gl: "mx"`, `hl: "es"`, `fetchJobDetails: false` y `maxResults` de 50.
  - Conversión de cada campo.
  - `via` sin "a través de".
  - Enlace de la bolsa absoluto en google.com, con el respaldo de búsqueda.
  - Una vacante sin `applyLink`: su enlace es la búsqueda en Google y no lleva respaldo.
  - Sin título se descarta; sin empresa queda "Empresa no indicada".
  - Sin token da `connection`; con token caducado, `expired`; si el actor falla, `unknown`.
  - Todas las peticiones van a `https://api.apify.com/`; ninguna a jobleads.com ni a google.com (FR-003).
- [X] T012 [P] [US1] Prueba de integración en tests/integration/portals-routes.test.ts:
  - la tarjeta "Google Empleos" con su descripción y el aviso de Apify;
  - sin marcar para una cuenta nueva;
  - sin Apify conectado se comporta igual que LinkedIn hoy: se puede marcar, pero muestra el aviso de que falta conectar
    Apify y la búsqueda no lo consulta.
- [X] T013 [P] [US1] Prueba de integración en tests/integration/search-routes.test.ts: una vacante de Google Empleos
  muestra en la tabla "Google Empleos · vía JobLeads" y el enlace "buscar en Google (se abre en otra pestaña)". Una sin
  enlace lleva la marca "buscar en Google" en el puesto.
- [X] T014 [P] [US1] Prueba de integración en tests/integration/export-routes.test.ts: Excel y Google Sheets suman la
  columna "Vía" con la bolsa (FR-013).

### Implementación

- [X] T015 [US1] Crear src/adapters/portals/google-jobs.ts con `googleJobsAdapter`, sobre `searchWithApify`, y sus
  funciones puras: limpiar `via`, armar el enlace de búsqueda, elegir el enlace de la bolsa y deducir la modalidad
  (T011).
- [X] T016 [US1] Registrar `googleJobsAdapter` en `PORTAL_ADAPTERS` de src/app.ts.
- [X] T017 [P] [US1] Mostrar la tarjeta en src/web/views/portals.ts con "Vacantes de JobLeads y otras bolsas que reúne
  Google. Requiere Apify." (T012).
- [X] T018 [P] [US1] Mostrar la bolsa y el enlace de respaldo en la tabla de src/web/views/search.ts, con los estilos
  que falten en public/css/app.css (T013).
- [X] T019 [P] [US1] Agregar la columna "Vía" en src/export/columns.ts (T014).

**Checkpoint**: Google Empleos busca y muestra sus vacantes con servicios falsos.

---

## Phase 4: User Story 2 - Respetar los filtros y no repetir vacantes (Priority: P1)

**Goal**: las vacantes cumplen la ventana, las modalidades y el piso salarial, sin repetidos.

**Independent Test**: con 7 días no aparece la de "hace 10 días"; la repetida con LinkedIn aparece una vez.

- [X] T020 [US2] Ampliar la prueba de contrato tests/contract/portals/google-jobs.test.ts con la ventana de días:
  ventana 1 y 7 → `week`; 15 → `week2`; 30 → `month` (research R3).
- [X] T021 [P] [US2] Prueba de integración en tests/integration/google-jobs-search.test.ts, con `runSearch` y el
  adaptador real sobre Apify falso:
  - "hace 10 días" no entra con ventana de 7 (SC-002);
  - el sueldo anual se compara con el piso;
  - la vacante repetida entre las dos corridas y con un LinkedIn falso aparece una sola vez (SC-003);
  - una vacante remota con ubicación "México" o "Cualquier lugar" entra en una búsqueda de Ciudad de México con la
    modalidad remota (US2, escenario 4);
  - la vacante guardada conserva `via` y `fallbackLink`;
  - Google Empleos sale en la consola con su barra.
- [X] T022 [US2] Implementar la elección de `datePosted` en src/adapters/portals/google-jobs.ts y lo que falte para
  que pasen T020 y T021.

---

## Phase 5: User Story 3 - Saber cuánto cuesta antes de buscar (Priority: P2)

**Goal**: el estimado de Apify incluye a Google Empleos.

- [X] T023 [P] [US3] Ampliar tests/unit/domain/apify-cost.test.ts y tests/integration/apify-cost.test.ts:
  - con `google_jobs`, el estimado suma 50 × US$0.005 por tema y grupo de modalidad;
  - sin él, no cambia;
  - el estimado nunca es menor que el máximo cobrable (SC-004).
- [X] T024 [US3] Agregar `google_jobs: 0.005` a `USD_PER_ITEM` en src/domain/apify-cost.ts (T023).
- [X] T025 [P] [US3] Prueba de integración en tests/integration/google-jobs-search.test.ts: con Google
  Empleos elegido, abrir Portales o Buscar no llama a `api.apify.com`; solo lo hace lanzar la búsqueda (constitución
  1.1.0).

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T026 [P] Ampliar tests/integration/accessibility.test.ts: Portales y la tabla con vacantes de Google Empleos pasan
  la revisión.
- [X] T027 [P] Actualizar README.md con Google Empleos, por qué se usa en lugar de JobLeads directo y su costo.
- [X] T028 Correr las puertas de calidad (tipos, Biome, suite, cobertura de 90 % o más), revisar Portales y la tabla en
  escritorio y celular, y desplegar con snapshot del volumen antes de la migración 008.
- [ ] T029 Prueba real (quickstart, sección "Con la cuenta real"). Requiere la aprobación de gasto de la persona. Se
  mide SC-001 y SC-005 (Google Empleos en menos de 60 s, con la hora de la consola) y se compara lo cobrado con el
  estimado (SC-004).

---

## Dependencies & Execution Order

- Setup (T001) → Foundational (T002–T010) → historias.
- Dentro de Foundational: T006 va antes de T007 a T010.
- US1 (T011–T019) primero.
- US2 (T020–T022) depende de T015.
- US3 (T023–T025) es independiente después de T006.
- Polish va al final; T029 va después del despliegue.

## Parallel Example: User Story 1

```text
T011 (contrato) ‖ T012 (Portales) ‖ T013 (tabla) ‖ T014 (exportación)
luego T015 → T016, con T017, T018 y T019 en paralelo
```

## Implementation Strategy

1. **MVP**: Setup, Foundational y US1. Se puede desplegar: el portal no gasta mientras nadie lo elija.
2. US2: filtros y duplicados.
3. US3: costo.
4. Polish, despliegue y prueba real.

## Notes

- Ninguna fixture lleva datos reales; las vacantes de ejemplo son inventadas.
- Marcar cada tarea `[X]` al terminarla.
