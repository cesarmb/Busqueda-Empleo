# Data Model: Estudio de LinkedIn, segunda entrega

Migración **006** sobre la base de la 002. 🔒 = cifrado con el `Cipher` (AES-256-GCM), como el CV.

## Cambios a tablas existentes

- `connections.tool`: el CHECK suma `publora` (SQLite no deja cambiar un CHECK: la tabla se reconstruye copiando las
  filas, como `user_sections` en la 005).
- `user_sections.section`: el CHECK suma `linkedin_publish`. Los administradores existentes la reciben en la misma
  migración (FR-001a).
- `studio_drafts`: sin cambio de columnas. "Programado" no es un estado del borrador: un borrador `approved` con una
  programación vigente se muestra "Programado para …" en la columna Aprobado. Al confirmarse la salida pasa a
  `published`, y con su primera lectura de métricas a `measured`.

## Tablas nuevas

### `studio_settings`: preferencias de publicación (1 por persona)
| Campo | Tipo | Reglas |
|---|---|---|
| user_id | TEXT PK → users | |
| publora_platform_id | TEXT | `linkedin-…`, elegido de `GET /platform-connections`; nulo hasta elegir |
| publora_account_name 🔒 | BLOB | nombre visible de la cuenta, para mostrar en cada confirmación |
| weekly_goal | INTEGER | 1–100, por omisión 15 (FR-016) |
| updated_at | TEXT ISO | |

### `studio_schedules`: programación de un borrador
| Campo | Tipo | Reglas |
|---|---|---|
| id | TEXT PK | |
| user_id | TEXT → users | índice |
| draft_id | TEXT → studio_drafts, `ON DELETE CASCADE` | una vigente por borrador |
| post_group_id | TEXT | el `postGroupId` de Publora |
| scheduled_at | TEXT ISO UTC | ≥ ahora + 10 min al confirmar (FR-006) |
| status | TEXT | `scheduled`, `unconfirmed`, `published`, `failed`, `cancelled` |
| idempotency_key | TEXT | una por confirmación (research R5) |
| posted_urn | TEXT | `urn:li:share:…`, al publicarse |
| permalink | TEXT | `https://`, al publicarse |
| published_at | TEXT ISO | fecha real |
| last_checked_at | TEXT ISO | última revisión (research R3) |
| last_error | TEXT | código y mensaje traducido, sin el texto del post |
| created_at, updated_at | TEXT ISO | |

Transiciones: `scheduled → published | failed | unconfirmed | cancelled`; `unconfirmed → published | failed`. Editar el
texto del borrador cancela una programación `scheduled` y le quita la aprobación (FR-003).

### `studio_interactions`: comentario o respuesta de la persona
| Campo | Tipo | Reglas |
|---|---|---|
| id | TEXT PK | |
| user_id | TEXT → users | índice |
| week_start | TEXT `YYYY-MM-DD` | semana en la que se publicó o se marcó hecha |
| kind | TEXT | `comment` (post ajeno) o `reply` (comentario recibido) |
| target_urn | TEXT | URN del post |
| parent_comment_urn | TEXT | solo en `reply` |
| account_index | INTEGER | cuenta del plan relacionada (0–9) o nula |
| content 🔒 | BLOB | JSON: `sourceText` (texto ajeno, ≤ 3,000), `options[]` (1–3 propuestas), `text` (el elegido, 1–1,250) |
| score_total | INTEGER | nota del humanizador del texto elegido |
| exception_reason | TEXT | 5–200, si se aprobó debajo del umbral |
| status | TEXT | `draft`, `published`, `done_manual`, `failed` |
| published_urn | TEXT | `commentUrn` de Publora |
| created_at, updated_at | TEXT ISO | se borra 30 días después de `created_at`: guarda el texto ajeno (FR-028) |

### `studio_received_comments`: comentarios en los posts propios
| Campo | Tipo | Reglas |
|---|---|---|
| id | TEXT PK | |
| user_id | TEXT → users | índice |
| draft_id | TEXT → studio_drafts, `ON DELETE CASCADE` | |
| comment_urn | TEXT | único por persona |
| content 🔒 | BLOB | JSON: `authorName`, `authorHeadline`, `authorUrl`, `text` (≤ 3,000) |
| commented_at | TEXT ISO | |
| replied | INTEGER 0/1 | por una respuesta del sitio o porque ya hay una respuesta de la persona en el hilo |
| fetched_at | TEXT ISO | se borra 30 días después (FR-028) |

### `studio_metrics`: lectura de métricas de un post
| Campo | Tipo | Reglas |
|---|---|---|
| id | TEXT PK | |
| user_id | TEXT → users | |
| draft_id | TEXT → studio_drafts, `ON DELETE CASCADE` | índice |
| read_at | TEXT ISO | |
| source | TEXT | `publora` o `apify` |
| impressions, members_reached, reactions, comments, reshares | INTEGER | nulos si la fuente no los da |

Se conservan mientras exista el borrador (FR-028).

### `studio_engagers`: quien reaccionó o comentó un post propio
| Campo | Tipo | Reglas |
|---|---|---|
| id | TEXT PK | |
| user_id | TEXT → users | |
| draft_id | TEXT → studio_drafts, `ON DELETE CASCADE` | índice |
| content 🔒 | BLOB | JSON: `name`, `headline`, `company`, `profileUrl` (`https://` o nulo) |
| kind | TEXT | `liker`, `commenter` o `both` |
| class | TEXT | `peer`, `recruiter`, `buyer`, `other` o `unknown` |
| class_reason | TEXT | ≤ 200, sin datos personales (por ejemplo "titular contiene 'talent'") |
| class_source | TEXT | `rules`, `ai` o `user` |
| fetched_at | TEXT ISO | se borra 30 días después (FR-028) |

Agregar a alguien a las cuentas del plan (FR-025) copia su nombre y enlace a `studio_weeks` de la semana siguiente; esa
copia sigue la retención del plan.

## Entidades de dominio (sin tabla)

- `ScheduleProposal` = `{ localDate, localTime, utcIso, source: "plan" | "default" | "user" }` (FR-004).
- `MetricsSummary` = `{ byPost[], weekTotals, byFormula[], byPillar[] }`, cada grupo con `{ key, posts, avg }` (FR-019).
- `Classification` = `{ class, reason, source }` (FR-022).
- `ApifyEstimate` = `{ actor, maxItems, usd }`, redondeado hacia arriba a centavos (FR-018, FR-021).

## Retención (`src/jobs/retention.ts`)

Diaria, junto a la purga de la 002: `studio_interactions` por `created_at`, `studio_received_comments` y
`studio_engagers` por `fetched_at`, todos a 30 días. Se cuenta en una prueba con reloj falso (SC-007).
