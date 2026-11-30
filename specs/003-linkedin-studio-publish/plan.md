# Implementation Plan: Estudio de LinkedIn (segunda entrega: publicar, comunidad y métricas)

**Branch**: `003-linkedin-studio-publish` | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/003-linkedin-studio-publish/spec.md`

## Summary

Cierra el ciclo semanal del estudio de la 002 en cuatro partes:
- **Programar posts aprobados** con Publora, siempre con fecha y con confirmación por post.
- **Fase 4 Comunidad**: comentar posts de las cuentas del plan y responder comentarios propios, aprobando cada texto,
  o en copiar y pegar sin el permiso de publicar.
- **Fase 5 Métricas**: por post, por semana y por fórmula.
- **Quién interactuó**: con Apify, clasificado con reglas propias y, si se pide, con la IA.

Enfoque técnico:
- Dos puertos nuevos con adaptadores por `fetch`: `PublishingService` (Publora) y `LinkedInReader` (Apify).
- Tres métodos nuevos en `StudioWriter`.
- Un trabajo periódico que confirma la salida de los posts.
- Una migración con seis tablas, cifradas donde hay contenido.
- Un permiso nuevo, `linkedin_publish`.
- Cero dependencias nuevas.

## Technical Context

**Language/Version**: TypeScript 5.x `strict` (con `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes`) sobre
Node.js 24 LTS, módulos ES nativos. Igual que la 001 y la 002.

**Primary Dependencies**: ninguna nueva. Publora y Apify por el `HttpClient` existente (`fetch`); la IA por los
adaptadores de la 002.

**Storage**: la misma SQLite. Migración 006:
- Reconstruye `connections` (suma `publora`) y `user_sections` (suma `linkedin_publish`).
- Crea `studio_settings`, `studio_schedules`, `studio_interactions`, `studio_received_comments`, `studio_metrics` y
  `studio_engagers`, cifradas con AES-256-GCM donde hay contenido ([data-model.md](data-model.md)).

**Testing**: `node:test`.
- **Unitarias puras**: conversión de hora de México a UTC, propuesta de fecha, parser de enlaces de LinkedIn,
  clasificación por reglas, resumen de métricas, estimados de costo y validadores.
- **Contrato**: Publora y Apify con `FakeHttpClient`; los métodos nuevos de `StudioWriter` en los tres adaptadores.
- **Integración**: rutas con servicios falsos que cuentan llamadas, una prueba por ruta 💲 y 📣 de que sin
  confirmación no se llama (SC-001), permisos, retención con reloj falso y registros sin secretos.
- **Aceptación**: clasificación con 50 titulares (SC-006).
- Cobertura de 90 % o más en `src/domain` y `src/shared`.

**Target Platform**: Fly.io, una máquina de 512 MB con volumen; navegadores de escritorio y móviles actuales.

**Project Type**: aplicación web monolítica renderizada en el servidor.

**Performance Goals**: programar en menos de 1 minuto desde el tablero (SC-002); pantallas del estudio en menos de 500
ms en el servidor sin contar llamadas externas; revisión de salidas cada 15 minutos.

**Constraints**:
- Nada visible para terceros ni con costo sin confirmación de esa petición (constitución 1.1.0, FR-026).
- Nunca publicar al momento (FR-006).
- Datos de terceros cifrados y purgados a 30 días (FR-028).
- Ni textos ni llaves en los registros (FR-029).
- Texto ajeno tratado como no confiable ante la IA (research R7).

**Scale/Scope**: decenas de personas; por persona, unos cuantos posts por semana, unas 15 interacciones y hasta 100
personas por post; 2 fases nuevas, unas 22 rutas y 6 tablas.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitución **1.1.0**.

| Principio / regla | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. TDD obligatorio | Cada tarea empieza en rojo. Publora, Apify, la IA, el reloj y los ids se inyectan; el trabajo de confirmación se prueba con reloj falso. | Pasa |
| II. TypeScript estricto | Validadores a mano para las respuestas de Publora, de Apify y de la IA, y para cada formulario (`src/validation/studio-*.ts`). Sin `any`. | Pasa |
| III. Cero frameworks pesados | Adaptadores por `fetch`; vistas con las plantillas existentes. Cero dependencias nuevas. | Pasa |
| IV. Código limpio | Dominio puro (hora, enlaces, clasificación, métricas, costos) separado de puertos y adaptadores. | Pasa |
| V. Simplicidad primero | Revisión periódica en vez de webhooks; permiso como una sección más; sin reacciones, mensajes directos ni páginas de empresa. | Pasa |
| Restricciones técnicas | Node LTS, ES modules, `node:test`, cobertura de 90 % o más, secretos fuera del código, versiones exactas. | Pasa |
| Terceros (1.1.0) | Publora y Apify se usan por su API pública; de la skill `linkedin-marketing` (MIT) solo se toma la forma de la API como referencia, sin copiar código. Reglas de clasificación y titulares de prueba propios; nada del paquete `li-*`. | Pasa |
| Acciones con costo o hacia afuera (1.1.0) | Rutas 💲 (IA y Apify) y 📣 (programar, reprogramar, cancelar, comentar y responder) con `confirm=yes` obligatorio y una prueba cada una de que sin él no se llama (contracts/http-routes.md). La revisión de salidas solo lee y no cuesta. | Pasa |

**Re-check post-diseño (Fase 1)**: el data-model, los contratos y el quickstart no agregan dependencias ni procesos
aparte. El trabajo de confirmación corre en la cola existente. Sigue pasando.

## Project Structure

### Documentation (this feature)

```text
specs/003-linkedin-studio-publish/
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones R1–R14
├── data-model.md        # Fase 1: migración 006, tablas, estados y retención
├── quickstart.md        # Fase 1: cómo validarlo de punta a punta
├── contracts/
│   ├── http-routes.md            # Rutas nuevas, marcas 💲 y 📣, errores de Publora
│   ├── publishing-and-reading.md # Puertos PublishingService y LinkedInReader
│   └── studio-writer.md          # Métodos nuevos de la IA
├── checklists/requirements.md
└── tasks.md             # Fase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── permissions.ts             # + sección linkedin_publish
│   └── studio/
│       ├── schedule.ts            # propuesta de fecha, hora de México ↔ UTC, mínimo de 10 min
│       ├── linkedin-url.ts        # URN desde un enlace (research R6)
│       ├── classify.ts            # reglas propias de clasificación (research R10)
│       ├── metrics.ts             # resumen por post, semana, fórmula y tipo de contenido
│       ├── studio-apify-cost.ts   # estimados de Apify
│       ├── publishing-port.ts     # PublishingService
│       ├── reader-port.ts         # LinkedInReader
│       └── writer-port.ts         # + draftComments, draftReply, classifyPeople
├── validation/studio-*.ts         # formularios nuevos y respuestas de Publora, Apify y la IA
├── adapters/
│   ├── publora.ts                 # PublishingService
│   ├── apify-linkedin.ts          # LinkedInReader sobre adapters/apify.ts
│   └── ai/{claude,openai,gemini}.ts
├── storage/
│   ├── migrations/006_linkedin_publish.ts
│   └── repositories/studio-{settings,schedules,interactions,received,metrics,engagers}.ts
├── jobs/
│   ├── confirm-publications.ts    # revisión cada 15 min (research R3)
│   └── retention.ts               # + purga a 30 días
└── web/
    ├── handlers/linkedin*.ts, connect.ts
    └── views/linkedin-{schedule,community,metrics,engagers}.ts, studio-consent-texts.ts
public/css/app.css

tests/
├── unit/domain/studio/            # schedule, linkedin-url, classify, metrics, costos
├── contract/                      # publora, apify-linkedin, ai/studio-* (métodos nuevos)
├── integration/studio-{schedule,community,metrics,engagers}.test.ts
├── acceptance/classify-headlines.test.ts
└── fixtures/classify/headlines.json  # 50 titulares propios con su clase esperada
```

**Structure Decision**: el mismo monolito de la 001 y la 002. El handler de LinkedIn se divide por fase
(`linkedin-community.ts`, `linkedin-metrics.ts`) para que ningún archivo crezca de más.

## Complexity Tracking

Sin violaciones de la constitución que justificar.
