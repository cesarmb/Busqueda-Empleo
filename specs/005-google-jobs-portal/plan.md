# Implementation Plan: Google Empleos como séptimo portal

**Branch**: `005-google-jobs-portal` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/005-google-jobs-portal/spec.md`

## Summary

Suma Google Empleos para traer las vacantes de JobLeads, que no se puede leer directamente, y de otras bolsas que reúne
Google. Funciona como Indeed y LinkedIn:
- un adaptador sobre `searchWithApify`, con el actor `crw/google-jobs-scraper` y la cuenta de Apify de la persona;
- requiere Apify y no queda elegido de inicio.

Cada vacante guarda su bolsa de origen y un enlace de respaldo a su búsqueda en Google. El piso salarial entiende los
sueldos anuales. La migración 008 reconstruye `portals` sin tocar las selecciones ni el historial. Cero dependencias
nuevas.

## Technical Context

**Language/Version**: TypeScript 5.x `strict` sobre Node.js 24 LTS, módulos ES nativos. Igual que la 001 a la 004.

**Primary Dependencies**: ninguna nueva. Apify por el cliente existente (`src/adapters/apify.ts`).

**Storage**: la misma SQLite. La migración 008, con `foreignKeysOff`:
- reconstruye `portals`: suma `google_jobs` y la columna `selected_by_default`;
- agrega `vacancies.via` y `vacancies.fallback_link` ([data-model.md](data-model.md)).

**Testing**: `node:test`.
- **Unitarias**:
  - `meetsSalaryFloor` con sueldos anuales;
  - la limpieza de `via`;
  - el enlace de búsqueda;
  - la elección de `datePosted`.
- **Contrato**: el adaptador con respuestas de ejemplo de Apify en `tests/fixtures/google-jobs/`.
- **Integración**:
  - la migración 008 con datos de la 007;
  - Portales;
  - la tabla de resultados con "vía" y "buscar en Google";
  - el estimado de costo;
  - la exportación con la columna "Vía";
  - una cuenta nueva sin Google Empleos.
- Cobertura de 90 % o más en `src/domain` y `src/shared`.

**Target Platform**: Fly.io, una máquina de 512 MB con volumen; navegadores de escritorio y móviles actuales.

**Project Type**: aplicación web monolítica renderizada en el servidor.

**Performance Goals**: Google Empleos en menos de 60 s en una búsqueda típica (SC-005). La prueba tardó 10 s por corrida
y las corridas van a la vez.

**Constraints**:
- Ningún gasto sin que la persona lance la búsqueda y tenga el portal elegido (constitución 1.1.0).
- No se salta ninguna verificación anti-bots (FR-003).
- El estimado de costo es un techo (SC-004).

**Scale/Scope**:
- 1 portal y 1 adaptador nuevos.
- 1 migración y 2 columnas.
- Cambios chicos en el sueldo, los duplicados, el costo, la tabla, Portales y la exportación.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitución **1.1.0**.

| Principio / regla | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. TDD obligatorio | Cada tarea empieza en rojo; Apify y el reloj se inyectan; la migración se prueba con una base de la 007. | Pasa |
| II. TypeScript estricto | Las respuestas del actor se validan a mano, campo por campo; sin `any`. | Pasa |
| III. Cero frameworks pesados | Reutiliza `searchWithApify` y el cliente de Apify. | Pasa |
| IV. Código limpio | Sueldo, bolsa, enlace y ventana son funciones puras; la E/S queda en el adaptador. | Pasa |
| V. Simplicidad primero | Sin detalles de pago, sin seguir redirecciones, solo México. | Pasa |
| Terceros (1.1.0) | El actor de un tercero se usa por su API pública con la cuenta de la persona; no se copia código. | Pasa |
| Acciones con costo (1.1.0) | Solo gasta al lanzar la búsqueda con el portal elegido. No queda elegido de inicio (prueba en la integración de cuentas nuevas). El estimado previo lo incluye. | Pasa |

**Re-check post-diseño**: el data-model agrega una columna a `portals` y dos a `vacancies`. `foreignKeysOff` protege las
tablas hijas de `portals`. Sigue pasando.

## Project Structure

### Documentation (this feature)

```text
specs/005-google-jobs-portal/
├── plan.md
├── research.md          # R1–R8
├── data-model.md        # migración 008
├── quickstart.md
├── contracts/google-jobs-adapter.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── vacancy.ts          # + google_jobs, via, fallbackLink
│   ├── salary.ts           # sueldos anuales en pesos con k/M
│   ├── dedupe.ts           # conserva via y fallbackLink
│   └── apify-cost.ts       # + google_jobs
├── adapters/portals/
│   ├── google-jobs.ts      # nuevo
└── (se registra en `PORTAL_ADAPTERS` de src/app.ts)
├── storage/
│   ├── migrations/008_google_jobs.ts
│   └── repositories/{portals,users,vacancies}.ts
├── export/columns.ts       # columna "Vía"
└── web/views/{search,portals}.ts
public/css/app.css           # marca "buscar en Google", si hace falta

tests/
├── unit/domain/{salary,google-jobs-helpers}.test.ts
├── contract/portals/google-jobs.test.ts
├── integration/migration-008.test.ts, …
└── fixtures/google-jobs/
```

**Structure Decision**: el mismo monolito. Google Empleos es un adaptador más de Apify.

## Complexity Tracking

Sin violaciones de la constitución que justificar.
