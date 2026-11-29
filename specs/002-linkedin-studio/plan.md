# Implementation Plan: Estudio de LinkedIn (primera entrega)

**Branch**: `002-linkedin-studio` | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-linkedin-studio/spec.md`

## Summary

Nueva sección "LinkedIn" del portal, con su propio permiso: un estudio en una sola pantalla con las 5 fases del flujo
semanal y un tablero Kanban de la semana. Esta entrega construye las fases 1 (voz, entrevista y Story Bank, plan semanal
con 10 cuentas), 2 (borradores con 21 fórmulas de gancho y vista previa de LinkedIn) y 3 (humanizador bilingüe con 5
indicadores y aprobación con excepción), en modo copiar y pegar. Enfoque técnico: se reutiliza toda la base de la 001
(servidor, enrutador, permisos, cifrado, consentimientos, adaptadores de IA y purga). Se agregan un puerto `StudioWriter`
sobre los tres adaptadores de IA, un humanizador propio y puro que corre igual en el navegador y en el servidor, cuatro
tablas cifradas y una pantalla renderizada en el servidor con mejoras progresivas. Sin dependencias nuevas.

## Technical Context

**Language/Version**: TypeScript 5.x en modo `strict` (con `noUncheckedIndexedAccess` y
`exactOptionalPropertyTypes`) sobre Node.js 24 LTS, módulos ES nativos. Igual que la 001.

**Primary Dependencies**: ninguna nueva. Se reutilizan las de la 001 (`@anthropic-ai/sdk` para Claude; ChatGPT y Gemini
por `fetch`); el resto es nativo (`node:http`, `node:crypto`, `node:sqlite`, `node:test`).

**Storage**: la misma base SQLite (`node:sqlite`, WAL). Migración 005: reconstruye `user_sections` para aceptar
`linkedin`, agrega `purpose` a `cv_consents` y crea `studio_voices`, `studio_stories`, `studio_weeks` y
`studio_drafts`, con el contenido personal cifrado con AES-256-GCM (research R7, data-model.md).

**Testing**: `node:test`; pruebas unitarias puras para el humanizador, los léxicos, el idioma, la vista previa, la
verificación de datos inventados y el Markdown de ida y vuelta; pruebas de integración de rutas con servidor real,
`StudioWriter` falso que cuenta llamadas y base en memoria; una prueba de aceptación con el corpus de 20 textos
(SC-002); pruebas de DOM con documento falso para las mejoras del navegador. Cobertura ≥ 90 % en `src/domain` y
`src/shared`. La velocidad (SC-001) se mide fuera de la suite con `npm run bench`; la suite no usa el reloj real
(principio I).

**Target Platform**: el mismo despliegue (Fly.io, una máquina de 512 MB con volumen); navegadores de escritorio y
móviles actuales.

**Project Type**: aplicación web monolítica (HTML renderizado en el servidor + JSON donde hace falta).

**Performance Goals**: calificación visible en < 1 s para textos de hasta 3,000 caracteres (SC-001), en el navegador y
sin red; pantalla del estudio en < 500 ms en el servidor.

**Constraints**: sin frameworks (III); la IA solo se llama con un `POST` explícito y con consentimiento del estudio
vigente (constitución 1.1.0, FR-015, FR-015a); nada se publica (SC-004); ningún contenido personal en registros
(FR-028); el material del paquete `li-*` no se copia (FR-029).

**Scale/Scope**: decenas de usuarios; por persona, unas decenas de historias, un plan por semana y unos cuantos
borradores por semana; 1 pantalla nueva con 3 fases activas, unas 25 rutas, 4 tablas.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitución **1.1.0**.

| Principio / regla | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. TDD obligatorio | Cada tarea empieza con su prueba en rojo. El humanizador es puro y determinista; la IA, el reloj y los ids se inyectan (`StudioWriter`, `Clock`, `IdGenerator`); el corpus de SC-002 es una prueba más de la suite. | Pasa |
| II. TypeScript estricto | Las respuestas de la IA, los formularios y los `voice.md` y `plan.md` importados pasan por validadores escritos a mano (`src/validation/studio-*.ts`). Sin `any`. | Pasa |
| III. Cero frameworks pesados | Plantillas literales con escape, enrutador propio, `textarea` con capa de resaltado sin bibliotecas; el código compartido llega al navegador como módulos ES, sin empaquetador. Cero dependencias nuevas. | Pasa |
| IV. Código limpio | Dominio puro en `src/domain/studio` y `src/shared/humanizer`; E/S en repositorios y adaptadores; léxicos como datos aparte. | Pasa |
| V. Simplicidad primero | Solo las fases 1 a 3. `StudioWriter` tiene tres implementaciones reales; sin arrastrar y soltar, sin tiempo real del servidor. | Pasa |
| Restricciones técnicas | Node LTS, ES modules, `node:test`, cobertura ≥ 90 %, secretos en variables de entorno, versiones exactas. | Pasa |
| Terceros (1.1.0) | 20 fórmulas de `linkedin-marketing` (MIT) adaptadas con atribución y su licencia citada; detector, léxicos, fórmula F21 y ejemplos escritos con criterio propio; nada del paquete `li-*` (sin licencia). | Pasa |
| Acciones con costo o hacia afuera (1.1.0) | Solo `POST /linkedin/interview` y `POST /linkedin/drafts/:id/generate` gastan saldo; cada una tiene prueba de que no llama sin la acción ni sin consentimiento. No hay acción de publicar. | Pasa |

**Re-check post-diseño (Fase 1)**: data-model, contratos y quickstart no agregan dependencias ni procesos. Hay dos
cambios de estructura, sin violaciones:
1. `src/shared/` se compila para el servidor y para el navegador, y para eso `tsconfig.client.json` pasa a
   `rootDir: "src"`. La salida queda en `public/js/client/` y `public/js/shared/`, y se actualizan las rutas de
   `PROGRESS_SCRIPT` y `portal-toggles`.
2. La cobertura incluye `build-test/src/shared/**`.

Sigue pasando.

## Project Structure

### Documentation (this feature)

```text
specs/002-linkedin-studio/
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones R1–R13
├── data-model.md        # Fase 1: tablas, cifrado, estados y retención
├── quickstart.md        # Fase 1: cómo validarlo de punta a punta
├── contracts/
│   ├── http-routes.md   # Rutas del estudio
│   └── studio-writer.md # Puerto de IA para borradores y entrevista
├── checklists/
│   └── requirements.md
└── tasks.md             # Fase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
src/
├── shared/humanizer/            # puro; corre en servidor y navegador
│   ├── score.ts                 # total, aprobación y faltantes (FR-025)
│   ├── checks.ts                # burstiness, specificity, slop, fingerprint, voice
│   ├── language.ts              # es / en / mixto
│   ├── clean.ts                 # "Limpiar lo mecánico" (FR-024)
│   ├── lexicon-es.ts            # léxico propio en español
│   └── lexicon-en.ts            # léxico propio en inglés
├── domain/
│   ├── permissions.ts           # + sección linkedin
│   └── studio/
│       ├── hook-formulas.ts     # 21 fórmulas (F1–F20 MIT con atribución + F21)
│       ├── week.ts              # semana lunes–domingo en hora de México, tarjetas del plan
│       ├── board.ts             # columnas, transiciones y atrasos
│       ├── preview.ts           # corte "…ver más" y conteo (FR-018)
│       ├── unsupported-facts.ts # datos sin respaldo (R11)
│       ├── writer-port.ts       # puerto StudioWriter
│       └── markdown/            # voice.md y plan.md de ida y vuelta
├── validation/studio-*.ts       # formularios, importaciones y salida de la IA
├── adapters/ai/                 # claude.ts, openai.ts, gemini.ts implementan StudioWriter
├── storage/
│   ├── migrations/005_linkedin_studio.ts
│   └── repositories/studio-*.ts # voces, historias, semanas, borradores (cifrados)
├── jobs/retention.ts            # + purga a 90 días (FR-027a)
├── web/
│   ├── handlers/linkedin.ts
│   └── views/linkedin*.ts, studio-consent-texts.ts
└── client/
    ├── humanizer-live.ts        # calificación y resaltado en vivo
    └── humanizer-live-model.ts
public/css/app.css               # estilos del estudio con los tokens Retícula

tests/
├── unit/shared/humanizer/       # calificadores, idioma, limpieza, léxicos
├── unit/domain/studio/          # fórmulas, semana, tablero, vista previa, datos sin respaldo, Markdown
├── unit/client/                 # modelo y DOM del humanizador en vivo
├── integration/studio-*.test.ts # rutas, permisos, consentimiento, cifrado, purga, costo
├── acceptance/humanizer-corpus.test.ts
└── fixtures/humanizer/{es,en}/{human,ai}/*.txt
```

**Structure Decision**: el mismo monolito de la 001 (`src/` con `domain`, `adapters`, `storage`, `web`, `client`).
Se agrega `src/shared/` para el único código que usan tanto el servidor como el navegador.

## Complexity Tracking

Sin violaciones de la constitución que justificar.
