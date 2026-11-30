# Implementation Plan: OpenRouter como cuarto proveedor de IA

**Branch**: `004-openrouter-provider` | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/004-openrouter-provider/spec.md`

## Summary

Suma OpenRouter junto a Claude, ChatGPT y Gemini, para el ranking contra el CV y para las cinco tareas de IA del
estudio. Cada persona escribe su llave y su modelo en Conectar. El portal valida ambos sin gastar y exige en cada
petición:
- servidores que no guardan ni entrenan;
- respuesta JSON estricta;
- que el propio modelo lea el PDF.

Enfoque técnico:
- Un adaptador nuevo por `fetch` (`src/adapters/ai/openrouter.ts`) sobre Chat Completions, con un puerto pequeño
  `ModelCatalog` para validar el modelo.
- `AiCredential` (`{ apiKey, model? }`) reemplaza la llave suelta en los métodos de los proveedores (research R6).
- La migración 007 amplía tres `CHECK` y agrega `connections.model`, sin borrar en cascada (data-model).
- Consentimientos nuevos para OpenRouter, guía en Conectar y avisos armados desde la lista de proveedores.
- Cero dependencias nuevas.

## Technical Context

**Language/Version**: TypeScript 5.x `strict` (con `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes`) sobre
Node.js 24 LTS, módulos ES nativos. Igual que la 001 a la 003.

**Primary Dependencies**: ninguna nueva. OpenRouter por el `HttpClient` existente.

**Storage**: la misma SQLite. La migración 007 reconstruye `connections` (suma `ai_openrouter` y la columna `model`),
`cv_consents` y `search_jobs` (suman `openrouter`), con las claves foráneas apagadas durante la reconstrucción
([data-model.md](data-model.md)).

**Testing**: `node:test`.
- **Unitarias**:
  - el validador del identificador de modelo (formato, `:free`, sufijos);
  - `providerList()`;
  - el mapeo de errores.
- **Contrato**: el adaptador con `FakeHttpClient` y respuestas de ejemplo en `tests/fixtures/openrouter/`:
  - el cuerpo exacto de cada uno de los 6 métodos;
  - los errores HTTP y los que llegan dentro de un 200;
  - `checkModel` con cada resultado;
  - la lista ZDR con y sin acceso.
- **Integración**:
  - la migración 007 con datos de la 006;
  - las rutas de Conectar;
  - el ranking con OpenRouter como preferido;
  - el estudio con OpenRouter;
  - la prueba de rutas 💲 sumando `openrouter.ai`;
  - la accesibilidad de Conectar;
  - que la llave no aparezca en los registros.
- **Pruebas existentes**: se actualizan al cambio de `AiCredential`, sin cambiar lo que comprueban.
- Cobertura de 90 % o más en `src/domain` y `src/shared`.

**Target Platform**: Fly.io, una máquina de 512 MB con volumen; navegadores de escritorio y móviles actuales.

**Project Type**: aplicación web monolítica renderizada en el servidor.

**Performance Goals**: conectar (3 lecturas a OpenRouter) en menos de 5 segundos con buena red. Pantallas sin cambio
de tiempo. La lista ZDR queda en memoria 1 hora para no sumar una lectura a cada petición.

**Constraints**:
- Nada con costo sin la confirmación de esa petición (constitución 1.1.0): las rutas de Conectar solo leen.
- Nunca relajar `zdr`. Nunca un lector de PDF intermedio (FR-006, FR-008).
- Ni llaves ni contenido en los registros (FR-019).
- Interfaz en español y accesible.

**Scale/Scope**: decenas de personas.
- 1 proveedor y 1 adaptador nuevos, 1 puerto pequeño y 1 migración.
- 1 ruta nueva y 1 ampliada.
- Unos 20 archivos tocados, la mitad por el cambio de firma a `AiCredential`.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitución **1.1.0**.

| Principio / regla | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. TDD obligatorio | Cada tarea empieza en rojo. La red, el reloj y el caché de la lista ZDR se inyectan; la migración se prueba con una base de la 006. | Pasa |
| II. TypeScript estricto | Las respuestas de OpenRouter (`/key`, `/models/{id}/endpoints`, `/endpoints/zdr`, `/chat/completions`) se validan a mano. El identificador de modelo se valida en `src/validation/`. Sin `any`. | Pasa |
| III. Cero frameworks pesados | Adaptador por `fetch`; cero dependencias. | Pasa |
| IV. Código limpio | El validador de modelo y el mapeo de errores son puros; la E/S queda en el adaptador. `AiCredential` evita pasar el modelo por caminos paralelos. | Pasa |
| V. Simplicidad primero | Un modelo para todo; sin lista desplegable de modelos, sin saldo en pantalla y sin BYOK. Caché simple en memoria. | Pasa |
| Restricciones técnicas | Node LTS, ES modules, `node:test`, cobertura de 90 % o más, secretos solo en variables de entorno y en la base cifrada. | Pasa |
| Terceros (1.1.0) | Solo la API pública de OpenRouter, sin código ajeno. | Pasa |
| Acciones con costo o hacia afuera (1.1.0) | Validar llave y modelo solo lee y no cuesta. Las llamadas que gastan pasan por las rutas 💲 existentes con `confirm=yes`; la prueba de rutas con costo suma `openrouter.ai`. Se fuerza el lector propio del modelo para que no haya cobros de OCR ocultos (research R4). | Pasa |

**Re-check post-diseño (Fase 1)**: el data-model agrega una columna y amplía restricciones; los contratos no agregan
procesos ni dependencias. El riesgo de borrado en cascada queda cubierto por `foreignKeysOff` y por su prueba. Sigue
pasando.

## Project Structure

### Documentation (this feature)

```text
specs/004-openrouter-provider/
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones R1–R11
├── data-model.md        # Fase 1: migración 007 y tipos
├── quickstart.md        # Fase 1: validación sin y con cuenta real
├── contracts/
│   ├── http-routes.md          # Conectar: rutas y mensajes
│   └── openrouter-adapter.md   # Peticiones, respuestas, errores y checkModel
├── checklists/requirements.md
└── tasks.md             # Fase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
src/
├── domain/
│   └── ranking-provider.ts        # + openrouter, AiCredential, ModelCatalog, ModelCheck, providerList()
├── validation/openrouter.ts       # identificador de modelo y respuestas de OpenRouter
├── adapters/ai/
│   ├── openrouter.ts              # nuevo
│   ├── common.ts                  # httpErrorDetail con código numérico y error_type
│   └── {claude,openai,gemini}.ts  # firma con AiCredential
├── storage/
│   ├── db.ts                      # opción foreignKeysOff por migración
│   ├── migrations/007_openrouter.ts
│   └── repositories/connections.ts # model, setModel, preferredAi con credential
├── jobs/rank-search.ts            # pasa credential
├── config.ts, app.ts              # cablea el proveedor con publicBaseUrl
└── web/
    ├── handlers/connect.ts, linkedin*.ts
    └── views/connect.ts, guides.ts, consent-texts.ts, studio-consent-texts.ts, search.ts, linkedin.ts

tests/
├── unit/validation/openrouter.test.ts
├── contract/ai/openrouter.test.ts
├── integration/migration-007.test.ts, connect-routes.test.ts, costly-actions-guard.test.ts, …
└── fixtures/openrouter/           # key, endpoints, zdr, completions y errores
```

**Structure Decision**: el mismo monolito. OpenRouter es un adaptador más bajo `src/adapters/ai/`.

## Complexity Tracking

Sin violaciones de la constitución que justificar.
