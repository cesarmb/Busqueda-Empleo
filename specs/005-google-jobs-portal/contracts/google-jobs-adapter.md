# Contract: adaptador de Google Empleos

`googleJobsAdapter: PortalAdapter` con `id: "google_jobs"`, sobre `searchWithApify` de `apify-common.ts`. Las pruebas
de contrato usan `FakeHttpClient` con respuestas de ejemplo de Apify en `tests/fixtures/google-jobs/`, armadas a mano a
partir de la forma de la prueba del 2026-12-03, sin datos reales de nadie.

## Entrada al actor (`crw/google-jobs-scraper`)

| Plan | `keyword` | `location` |
|---|---|---|
| presencial/híbrido | tema | "<ubicación>, México" ("Ciudad de México, México" para CDMX) |
| remoto | "<tema> remoto" | "México" |

Siempre: `maxResults: APIFY_ITEMS_PER_RUN`, `gl: "mx"`, `hl: "es"`, `fetchJobDetails: false` y `datePosted` según la
tabla de research R3. Sin token de Apify no se llama a nada (`connection`).

## Vacante que devuelve

| Campo | Origen |
|---|---|
| `title`, `company` | `title`, `companyName`. Si falta el título, la vacante se descarta; si falta la empresa, queda "Empresa no indicada" |
| `location` | `location` |
| `link` | `applyLink` de su bolsa → `https://www.google.com` + `link`. Si no hay `applyLink`, la búsqueda en Google |
| `fallbackLink` | búsqueda en Google, solo si `link` no lo es |
| `via` | `via` sin "a través de"/"via"; null si viene vacío |
| `salary` | `metadata.salary` tal cual, o null |
| `publishedOn`, `publishedApprox` | `parsePublished(metadata.postedAt, hoy)`; si no se entiende, "Hace ~1 mes" y aproximada |
| `modality` | texto de título y descripción (research R3); "Remoto" en el plan remoto si el texto no dice otra cosa |
| `description` | `description` o null |

Búsqueda en Google: `https://www.google.com/search?ibp=htl;jobs&q=` + `encodeURIComponent("<título> <empresa>")`.

## Errores

Los mismos que `runApifyActor`:
- `connection`: sin token.
- `expired`: el token caducó.
- `unknown`: el actor falló, Apify no respondió o la búsqueda se canceló.

## Pantalla

- **Tabla de resultados**: la columna "Portales" muestra "Google Empleos · vía JobLeads".
- **Enlace de respaldo**: si la vacante lo tiene, va junto al puesto: "buscar en Google (se abre en otra pestaña)".
- **Enlace principal que es la búsqueda**: el puesto enlaza ahí y lleva la marca "buscar en Google".
- **Portales**: la tarjeta "Google Empleos" dice "Vacantes de JobLeads y otras bolsas que reúne Google. Requiere
  Apify." y no queda marcada de inicio.
- **Exportación**: suma la columna "Vía".
