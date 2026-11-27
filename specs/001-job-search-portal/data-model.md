# Data Model: Portal web de búsqueda de empleo multiportal

**Feature**: 001-job-search-portal | **Date**: 2026-11-26 | **Spec**: [spec.md](./spec.md)

Persistencia en SQLite (ver [research.md](./research.md) R3). Fechas en ISO 8601 UTC salvo indicación.
Los campos marcados *(cifrado)* se guardan con AES-256-GCM (R6). IDs: UUID v4 en texto.

## Entidades

### users
| Campo | Tipo | Reglas |
|---|---|---|
| id | texto | PK |
| email | texto | Único, en minúsculas; correo de Google; obligatorio (FR-031) |
| name | texto | 1–100 caracteres |
| role | texto | `user` \| `admin` |
| status | texto | `active` \| `deactivated` \| `erased` |
| created_at, updated_at | fecha | |
| deactivated_at | fecha \| null | |
| erased_at | fecha \| null | Tras la eliminación definitiva, `name` = "Cuenta eliminada" y `email` = hash irreversible para conservar la unicidad sin el dato |

**Transiciones** (FR-033, FR-033a–c):

```text
active ──baja lógica──▶ deactivated ──reactivar──▶ active
active | deactivated ──eliminación definitiva (a petición)──▶ erased   (terminal)
```

**Invariantes**: siempre existe al menos un `admin` con `status = active` (FR-034); un usuario `erased` no
tiene CV, consentimiento, búsquedas, resultados, exportaciones, selección de portales ni conexiones.

### user_sections
| Campo | Tipo | Reglas |
|---|---|---|
| user_id | texto | FK users |
| section | texto | `home` \| `search` \| `portals` \| `connect` \| `admin_portals` \| `admin_users` |

PK compuesta. Regla de dominio (FR-032a–c): `section ∈ maxSections(role)`; un `admin` siempre conserva
`admin_users`; al dar de alta o cambiar el rol se asigna `maxSections(role)` completo.

| Rol | Máximo de secciones |
|---|---|
| user | home, search, portals, connect |
| admin | home, search, portals, connect, admin_portals, admin_users |

### sessions
| Campo | Tipo | Reglas |
|---|---|---|
| id_hash | texto | PK; hash SHA-256 del identificador de la cookie (la cookie nunca se guarda en claro) |
| user_id | texto | FK users |
| csrf_token | texto | Aleatorio, 256 bits |
| created_at, last_seen_at | fecha | Expira con 30 min sin actividad (FR-006) |

Se borran todas las sesiones de un usuario al darlo de baja o eliminarlo (FR-033).

### oauth_states
Estado temporal del inicio de sesión y de la conexión con Google: `state`, `code_verifier` *(cifrado)*,
`purpose` (`login` \| `connect_sheets`), `user_id` (null en login), `expires_at` (10 min).

### portals
| Campo | Tipo | Reglas |
|---|---|---|
| id | texto | PK fijo: `occ`, `hireline`, `indeed`, `michael_page`, `computrabajo`, `linkedin` |
| name | texto | Nombre visible |
| active | booleano | Lo cambia solo un administrador (FR-030) |
| requires_connection | texto \| null | `apify` o null |

Catálogo cerrado: solo portales con adaptador en el código (Clarificación P1 = A). Sembrado en la
migración inicial, los seis activos (FR-024).

### user_portal_selection
`user_id` + `portal_id` (PK compuesta). Se conserva entre sesiones (FR-023). Al reactivar un portal, no
se marca para nadie (Historia 7, escenario 2).

### connections
| Campo | Tipo | Reglas |
|---|---|---|
| id | texto | PK |
| user_id | texto | FK users; las conexiones son personales (FR-028) |
| tool | texto | `google_sheets` \| `apify` \| `ai_anthropic` \| `ai_openai` \| `ai_gemini` |
| status | texto | `connected` \| `expired` \| `revoked` |
| secret | blob *(cifrado)* | Token de actualización de Google, token de Apify o llave de API del proveedor de IA |
| secret_hint | texto \| null | Últimos 4 caracteres de la llave, para mostrarla sin revelarla |
| preferred_for_ranking | booleano | Solo en conexiones `ai_*`; como máximo una en `true` por usuario (FR-017e1) |
| connected_at, last_checked_at | fecha | |

Único por (`user_id`, `tool`). Nunca se devuelve `secret` en respuestas, vistas ni registros (FR-027).
Si el usuario conecta un solo proveedor de IA, ése queda como preferido automáticamente; al desconectar el
preferido, ninguno queda preferido hasta que el usuario elija otro.

### cvs
| Campo | Tipo | Reglas |
|---|---|---|
| user_id | texto | PK y FK users (un CV vigente por usuario) |
| file_name | texto | |
| content | blob *(cifrado)* | PDF, máximo 5 MB |
| uploaded_at | fecha | |

### cv_consents
`user_id`, `provider` (`anthropic` \| `openai` \| `gemini`), `granted_at`, `revoked_at` (null si
vigente), `text_version` (versión del texto de consentimiento de ese proveedor). Historial completo para
FR-017g; vigente = último registro sin `revoked_at` para ese usuario y proveedor (FR-017d1).

### search_jobs
| Campo | Tipo | Reglas |
|---|---|---|
| id | texto | PK |
| user_id | texto | FK users |
| filters | JSON | Validado (ver abajo) |
| portals | JSON | Lista de ids de portal consultados |
| status | texto | `queued` \| `running` \| `done` \| `done_with_failures` \| `cancelled` \| `failed` |
| progress | JSON | Por portal: `pending` \| `running` \| `ok` \| `failed`, con número de resultados y error legible |
| with_ranking | booleano | true solo si al iniciar había CV, proveedor de IA preferido conectado y consentimiento vigente para ese proveedor |
| ranking_provider | texto \| null | `anthropic` \| `openai` \| `gemini`; el proveedor usado |
| ranking_status | texto | `none` \| `pending` \| `done` \| `failed` |
| ranking_error | texto \| null | Motivo legible si falló (llave rechazada, sin saldo, sin respuesta) |
| created_at, finished_at | fecha | Se purga a los 30 días con sus resultados |

**Transiciones** (FR-016a–d):

```text
queued ─▶ running ─▶ done
                  ├─▶ done_with_failures   (al menos un portal falló, al menos uno respondió)
                  ├─▶ failed               (todos fallaron)
queued | running ─▶ cancelled              (usuario cancela, baja o eliminación de la cuenta)
```

Regla: como máximo 2 búsquedas `queued` o `running` por usuario.

**Filtros** (FR-009, FR-010):
| Campo | Reglas |
|---|---|
| topics | 1–5 temas, cada uno 2–40 caracteres |
| window_days | 1 \| 7 \| 15 \| 30 |
| modalities | subconjunto no vacío de `onsite`, `hybrid`, `remote` |
| location | texto; por defecto "Ciudad de México" |
| salary_floor | entero ≥ 0 en MXN mensuales, opcional |

### vacancies
| Campo | Tipo | Reglas |
|---|---|---|
| id | texto | PK |
| search_job_id | texto | FK search_jobs |
| title, company, link | texto | `link` es URL absoluta https |
| modality | texto | `Presencial` \| `Híbrido` \| `Remoto` \| `No especifica` \| `No verificado` |
| location, salary | texto | `salary` "Sueldo no publicado" si falta |
| published_on | texto | AAAA-MM-DD o "Hace ~N semanas" |
| published_approx | booleano | FR-013 |
| topic | texto | Tema o "Java + IA" |
| english | texto | Una de las etiquetas fijas de FR-014 |
| portals | JSON | Lista de portales de origen tras deduplicar (FR-015) |
| applicants | entero \| null | Solo LinkedIn |
| dedupe_key | texto | Empresa + puesto normalizados (minúsculas, sin acentos ni "Sr/Senior/Híbrido/CDMX") |
| rank, score | entero \| null | Solo con ranking; score 0–100 |
| why | texto \| null | Solo con ranking |
| score_source | texto \| null | `description` \| `card` (FR-017b) |

Único por (`search_job_id`, `dedupe_key`).

### exports
`id`, `search_job_id`, `user_id`, `kind` (`xlsx` \| `google_sheets`), `sheet_url` (solo Sheets),
`created_at`. Nunca se sobrescribe una exportación anterior (FR-020).

### portal_health_events
`id`, `portal_id`, `occurred_at`, `ok` (booleano), `error_message` (texto legible, sin datos personales).
El panel agrega los últimos 7 días; "con fallas" = las 3 consultas más recientes fallaron (FR-030c). Se
purga a los 30 días.

### audit_log
`id`, `occurred_at`, `actor_user_id`, `action` (`user_created`, `user_deactivated`, `user_reactivated`,
`user_erased`, `sections_changed`, `role_changed`, `portal_activated`, `portal_deactivated`,
`cv_consent_granted`, `cv_consent_revoked`), `target` (id de usuario o portal), `details` (JSON sin datos
personales). Se conserva al menos 1 año, incluso si el usuario afectado fue eliminado (FR-035, FR-033a).

## Relaciones

```text
users 1─N user_sections
users 1─N sessions
users 1─N user_portal_selection N─1 portals
users 1─N connections
users 1─1 cvs
users 1─N cv_consents
users 1─N search_jobs 1─N vacancies
search_jobs 1─N exports
portals 1─N portal_health_events
users 1─N audit_log (como actor)
```

## Retención

| Dato | Plazo |
|---|---|
| Búsquedas, vacantes y exportaciones | 30 días |
| Eventos de salud de portal | 30 días (el panel muestra 7) |
| Auditoría | Mínimo 1 año |
| CV, consentimiento, conexiones | Hasta que el usuario los borre o se eliminen sus datos |
| Sesiones | Hasta 30 min sin actividad |
