# Data Model: Google Empleos

Migración **008_google_jobs**, con `foreignKeysOff` (research R7).

## `portals` (se reconstruye)

| Columna | Cambio |
|---|---|
| `id` | `CHECK (id IN ('occ', 'hireline', 'indeed', 'michael_page', 'computrabajo', 'linkedin', 'google_jobs'))` |
| `selected_by_default` | **Nueva**, `INTEGER NOT NULL DEFAULT 1 CHECK (selected_by_default IN (0, 1))`. Si se elige al crear un usuario |

- Fila nueva: `('google_jobs', 'Google Empleos', active 1, requires_connection 'apify', selected_by_default 0)`.
- Se copian las seis filas existentes con `selected_by_default = 1`, conservando su `active`.

## `vacancies` (columnas nuevas)

| Columna | Tipo | Regla |
|---|---|---|
| `via` | `TEXT NULL` | Bolsa de origen cuando llegó por Google Empleos ("JobLeads", "LinkedIn"…); NULL en los demás portales |
| `fallback_link` | `TEXT NULL` | Búsqueda de la vacante en Google Empleos, como respaldo del enlace principal; NULL si el principal ya es esa búsqueda o el portal no es Google Empleos |

Ambas se agregan con `ALTER TABLE … ADD COLUMN`.

## Tipos

- `PortalId` suma `"google_jobs"`. `PORTAL_IDS` y `PORTAL_NAMES` suman "Google Empleos".
- `Vacancy` y `RawVacancy` suman `via: string | null` y `fallbackLink: string | null`, opcionales en `RawVacancy` para
  no tocar los otros seis adaptadores.
- Al juntar duplicados (`dedupe.ts`) se conserva el primer `via` y el primer `fallbackLink` no nulos.

## Reglas

- Las selecciones de portales, el historial de salud, las búsquedas y las vacantes existentes quedan intactos
  (SC-006). La prueba de la migración los revisa con datos de la 007.
- Las cuentas nuevas reciben los portales activos con `selected_by_default = 1`, así que Google Empleos no queda
  elegido.
