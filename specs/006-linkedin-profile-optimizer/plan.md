# Implementation Plan: Fase 0, Optimizador de Perfil de LinkedIn

**Branch**: `006-linkedin-profile-optimizer` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/006-linkedin-profile-optimizer/spec.md`

## Summary

El estudio de LinkedIn suma una Fase 0 "Perfil", antes de Estrategia. Es una pantalla con el formulario del perfil
pegado, el marcador sobre 100, las 12 tarjetas "arreglar primero" y las comparativas con botón "Copiar bloque".

Lo nuevo:
- una rúbrica propia (dominio puro);
- dos métodos más en el puerto `StudioWriter`, implementados en los 4 adaptadores de IA;
- la migración 009 con dos tablas cifradas;
- un manejador y una vista nuevos;
- un módulo de cliente para copiar.

Sin dependencias nuevas.

## Technical Context

**Language/Version**: TypeScript 5.x `strict` sobre Node.js 24 LTS, módulos ES nativos. Igual que la 001 a la 005.

**Primary Dependencies**: ninguna nueva. Se reutilizan:
- el puerto `StudioWriter` y sus adaptadores;
- el humanizador de `src/shared/humanizer`;
- el `Cipher`;
- el consentimiento del estudio.

**Storage**: la misma SQLite. La migración 009 crea `studio_profiles` y `studio_profile_reviews`
([data-model.md](data-model.md)). Son tablas nuevas, así que no hay reconstrucción ni riesgo de borrado en cascada.

**Testing**: `node:test`.
- **Unitarias**:
  - la rúbrica (suma 100, 12 criterios);
  - las reglas de foto, banner y URL;
  - `validateScore`;
  - el orden "arreglar primero";
  - la huella del perfil;
  - los límites por sección;
  - el modelo de copiar.
- **Contrato**: `scoreProfile` y `proposeProfile` en los 4 adaptadores, con respuestas de ejemplo en
  `tests/fixtures/studio-profile/`.
- **Integración**:
  - rutas de la Fase 0 (guardar, calificar, proponer y borrar);
  - consentimiento `2026-12-11.1`;
  - `costly-actions-guard` con las 2 rutas nuevas;
  - `no-secrets-in-logs` con el texto del perfil;
  - accesibilidad de la vista;
  - la barra con 6 pasos.
- Cobertura de 90 % o más en `src/domain` y `src/shared`.

**Target Platform**: Fly.io, una máquina de 512 MB con volumen; navegadores de escritorio y móviles actuales.

**Project Type**: aplicación web monolítica renderizada en el servidor.

**Performance Goals**: el formulario se guarda en menos de 300 ms. La calificación depende de la IA y tiene un tope de
60 s; en total, de pegar a ver la calificación en menos de 3 minutos (SC-001).

**Constraints**:
- Ninguna llamada a la IA sin pulsar "Calificar con IA" o "Proponer cambios" y sin el consentimiento vigente
  (constitución 1.1.0, SC-003).
- Texto del perfil cifrado y fuera de los registros (SC-006).
- CSP `self` sin estilos en línea.
- Todo en español.

**Scale/Scope**:
- 1 fase, 1 vista, 1 manejador con 4 rutas y 2 tablas.
- 2 métodos de IA en 4 adaptadores.
- 1 módulo de cliente.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitución **1.1.0**.

| Principio / regla | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. TDD obligatorio | Cada tarea empieza en rojo; IA, reloj y cifrado se inyectan con los dobles existentes. | Pasa |
| II. TypeScript estricto | Las respuestas de la IA se validan campo por campo (`validateScore`, `validateProposals`); sin `any`. | Pasa |
| III. Cero frameworks pesados | HTML del servidor con la plantilla `html` existente; el cliente es un módulo pequeño sin librerías. | Pasa |
| IV. Código limpio | Rúbrica, reglas, orden, huella y límites son funciones puras; la E/S vive en el manejador y los adaptadores. | Pasa |
| V. Simplicidad primero | Solo la última reseña más el total anterior; la desactualización sale de una huella, no de una bandera; una sola llamada por acción. | Pasa |
| Terceros (1.1.0) | La rúbrica es propia. De li-profile (sin licencia) no se toma nada. Las ideas de linkedin-profile-optimizer (MIT) llevan atribución en el código y en el README (research R1). | Pasa |
| Acciones con costo (1.1.0) | "Calificar con IA" y "Proponer cambios" son las únicas llamadas, marcadas con 💲 y protegidas por consentimiento. `costly-actions-guard` prueba que sin la acción no hay llamada. Nada se publica: el portal nunca toca el perfil. | Pasa |

**Re-check post-diseño**: el data-model agrega 2 tablas nuevas con texto cifrado, y los contratos solo agregan rutas
POST con CSRF. Sigue pasando.

## Project Structure

### Documentation (this feature)

```text
specs/006-linkedin-profile-optimizer/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-routes.md
│   └── studio-writer-profile.md
└── tasks.md            # /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── domain/studio/
│   ├── profile-rubric.ts        # NUEVO: 12 criterios, pesos, límites, reglas, orden, huella
│   ├── profile-input.ts         # NUEVO: ProfileInput y validateProfileInput
│   ├── profile-review.ts        # NUEVO: validateScore, validateProposals, armar la reseña
│   └── writer-port.ts           # + ProfileScoreRequest/ProposalRequest, esquemas e instrucciones
├── adapters/ai/
│   ├── claude.ts gemini.ts openai.ts openrouter.ts   # + scoreProfile, proposeProfile
│   └── common.ts                # + profileScoreOutcome, profileProposalOutcome
├── storage/
│   ├── migrations/009_studio_profile.ts               # NUEVO
│   ├── db.ts                    # registra la 009
│   └── repositories/studio-profiles.ts                # NUEVO
├── web/
│   ├── handlers/linkedin-profile.ts                    # NUEVO: 4 rutas
│   ├── handlers/linkedin.ts     # fase "profile" en el render
│   ├── views/linkedin-profile.ts                       # NUEVO: formulario, marcador, tarjetas, comparativas
│   ├── views/linkedin.ts        # StudioPhase += profile, barra desde 0, indicador
│   └── views/studio-consent-texts.ts                   # texto y versión 2026-12-11.1
├── client/
│   ├── copy-block-model.ts      # NUEVO
│   ├── copy-block.ts            # NUEVO
│   └── disable-on-submit.ts     # NUEVO: deshabilita el botón al enviar
└── app.ts                       # registra el manejador

public/css/app.css               # .profile-score, .criteria-cards, .compare (2 columnas / apiladas)
README.md                        # Atribución: linkedin-profile-optimizer

tests/
├── unit/domain/studio/profile-rubric, profile-input, profile-review, profile-instructions (.test.ts)
├── unit/client/copy-block-model, copy-block-dom, disable-on-submit-dom (.test.ts)
├── contract/ai/profile-*.test.ts
├── fixtures/studio-profile/
└── integration/studio-profile.test.ts, migration-009.test.ts (+ guard, logs, a11y, consent)
```

**Structure Decision**: el monolito actual; la Fase 0 sigue el patrón de las fases 4 y 5, con manejador y vista
propios enganchados al render del estudio.

## Complexity Tracking

Sin violaciones de la constitución que justificar.
