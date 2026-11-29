# Data Model: Estudio de LinkedIn (primera entrega)

Migración **005** (nunca se edita una publicada). Todo campo marcado 🔒 se guarda cifrado con el `Cipher` AES-256-GCM
existente; el resto va en claro porque se usa para consultar, ordenar o purgar. Todas las tablas son personales: se
agregan a `PERSONAL_TABLES` y se borran en la eliminación definitiva (FR-027).

## Cambios en tablas existentes

### `user_sections` (reconstruida)
- `section` acepta además `'linkedin'` en su `CHECK`.
- Al migrar: se insertan `(admin_id, 'linkedin')` para cada administrador activo (FR-001a).

### `cv_consents`
- Nueva columna `purpose TEXT NOT NULL DEFAULT 'ranking' CHECK (purpose IN ('ranking', 'studio'))`.
- "Vigente" pasa a ser por `(user_id, provider, purpose)` con `revoked_at IS NULL` (FR-015a, FR-015b).

## Tablas nuevas

### `studio_voices` — Perfil de voz (1 por persona)
| Campo | Tipo | Reglas |
|---|---|---|
| user_id | TEXT PK → users | |
| content 🔒 | BLOB | JSON: `whoIAm`, `audience`, `tone`, `wordsIUse[]`, `wordsIAvoid[]`, `topics[]`; cada texto ≤ 1,000 caracteres, cada lista ≤ 50 elementos de ≤ 60 |
| updated_at | TEXT ISO | |

### `studio_stories` — Historia del Story Bank
| Campo | Tipo | Reglas |
|---|---|---|
| id | TEXT PK | |
| user_id | TEXT → users | índice |
| content 🔒 | BLOB | JSON: `topic` (rol, número, momento clave, aprendizaje, postura u otro), `question` ≤ 500, `answer` 1–4,000 |
| created_at, updated_at | TEXT ISO | |

### `studio_weeks` — Plan semanal (1 por semana y persona)
| Campo | Tipo | Reglas |
|---|---|---|
| id | TEXT PK | |
| user_id | TEXT → users | único con `week_start` |
| week_start | TEXT `YYYY-MM-DD` | lunes, hora de México |
| content 🔒 | BLOB | JSON: `days[7]` y `accounts[]` (ver abajo) |
| updated_at | TEXT ISO | |

- **Día** (`days[i]`, i = 0 lunes … 6 domingo): `mode` = `"post"` o `"engage"`; si `post`: `pillar` (texto ≤ 40),
  `formulaId` (F1–F21), `time` (`HH:MM`), `language` (`"es"` o `"en"`), `topic` (≤ 200).
- **Cuenta objetivo** (`accounts[]`): exactamente 10 al guardar el plan completo: 5 `reach`, 3 `peer`, 2 `buyer`; cada
  una con `name` (1–80) y `url` opcional (https).

### `studio_drafts` — Borrador / tarjeta
| Campo | Tipo | Reglas |
|---|---|---|
| id | TEXT PK | |
| user_id | TEXT → users | índice con `week_start` |
| week_start | TEXT `YYYY-MM-DD` | semana a la que pertenece |
| day_index | INTEGER NULL | 0–6 si viene del plan; NULL si es suelto |
| status | TEXT | `plan`, `draft`, `quality`, `approved`, `published`, `measured` |
| language | TEXT | `es` o `en` |
| formula_id | TEXT NULL | F1–F21 |
| content 🔒 | BLOB | JSON: `idea` ≤ 2,000, `hooks[3]` (cada uno ≤ 300), `chosenHook` 0–2, `text` ≤ 3,000, `unsupported[]` (datos sin respaldo, R11) |
| score_total | INTEGER NULL | 0–100, última calificación |
| scores | TEXT NULL | JSON en claro con las 5 notas (no contiene texto del usuario) |
| approved_at | TEXT NULL | |
| exception_reason 🔒 | BLOB NULL | 5–200 caracteres; solo si se aprobó con excepción (FR-025a) |
| created_at, updated_at | TEXT ISO | |

## Transiciones de estado de un borrador

```
plan ──(abrir y guardar en Creación)──► draft ──(guardar / "Enviar a calidad")──► quality
quality ──(total ≥ 70 y ninguna < 55)──► approved
quality ──(motivo 5–200 caracteres)──► approved  [con excepción]
approved ──(marcar a mano)──► published ──(marcar a mano)──► measured
quality / approved ──(editar el texto)──► quality   (la aprobación se pierde si cambia el texto)
```

- El servidor recalcula la nota al aprobar; nunca confía en la que manda el navegador.
- Una tarjeta en `plan` o `draft` cuyo día ya pasó se muestra como atrasada (sin cambiar de estado).
- Crear o cambiar un día `post` del plan crea o actualiza su tarjeta en `plan`; cambiarlo a `engage` borra la tarjeta
  solo si sigue en `plan`.

## Retención (FR-027a)

- `studio_voices` y `studio_stories`: hasta que la persona los borre.
- `studio_weeks` y `studio_drafts` con `approved_at IS NULL`: se borran cuando `week_start + 7 días + 90 días < hoy`.
- `studio_drafts` aprobados: hasta que la persona los borre.

## Calificación (no se guarda como tabla)

`Score` = `{ total, burstiness, specificity, slop, fingerprint, voice, language, mixed, marks[] }`, con cada `mark`
= `{ start, end, kind: "cliche" | "dash" | "invisible" | "typography", reason, suggestion }`. Las posiciones son índices
del texto; el resaltado las pinta sin guardarlas.
