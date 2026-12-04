# Research: Google Empleos como séptimo portal

Fecha: 2026-12-03. Fuentes:
- La prueba real del 2026-12-03, aprobada hasta US$0.50 y con un gasto de unos US$0.02.
- La tienda pública de Apify (`api.apify.com/v2/store`).
- El esquema de entrada publicado de cada actor.
- El código actual de los portales de Apify (`src/adapters/portals/apify-common.ts`, `occ-apify.ts`, `linkedin.ts`).

## R1. Por qué Google Empleos y no JobLeads directo

- **Decisión**: leer Google Empleos con un actor de Apify de un tercero, usando la cuenta de Apify de la persona. JobLeads
  no se lee directamente.
- **Por qué**:
  - Todas las páginas de jobleads.com responden 403 con la verificación anti-bots de Cloudflare, y saltarla está fuera de
    lo permitido (constitución 1.1.0 y FR-003).
  - No hay actor de Apify para JobLeads.
  - Google Empleos publica las vacantes "a través de JobLeads": en la prueba fueron 19 de 23.
- **Alternativas**:
  - Pedir a JobLeads una API o un feed: queda abierta; no depende del portal.
  - Construir un actor propio: también se saltaría la verificación.

## R2. Actor: `crw/google-jobs-scraper`

- **Decisión**: `crw/google-jobs-scraper`, sin pedir detalles por vacante (`fetchJobDetails: false`).
- **Prueba del 2026-12-03** ("java", Ciudad de México, `datePosted: "week"`, 25 máximo):

| Actor | Resultado | Vía JobLeads | Datos |
|---|---|---|---|
| `crw/google-jobs-scraper` | 23 vacantes en 10 s | 19 | completos |
| `orgupdate/google-jobs-scraper` | 10 vacantes | 1 | sin título ni empresa |
| `epctex/google-jobs-scraper` | falló | — | — |

- **Precio** (tienda): US$0.005 por vacante y US$0.00005 por corrida. Pedir detalles cuesta US$0.002 más por vacante y
  no se usa (clarificación 1).
- **Entrada**:

  ```json
  { "keyword": "<tema>", "location": "<ubicación>", "maxResults": 50, "gl": "mx", "hl": "es",
    "datePosted": "<any|week|week2|month>", "fetchJobDetails": false }
  ```

- **Salida por vacante**:
  - `title`, `companyName`, `location`, `description`, `logo`;
  - `via` (por ejemplo "a través de JobLeads");
  - `metadata.postedAt` ("hace 3 días"), `metadata.salary` ("De $600 k a $900 k por año"), `metadata.scheduleType`;
  - `applyLink: [{ title: "Postularse en JobLeads", link: "/goto?url=…" }]`, con el enlace relativo a google.com.

## R3. Filtros

- **Ventana de días**: el actor solo acepta `week`, `week2` y `month`. El portal elige la más chica que cubre la
  ventana:

  | Ventana del portal | `datePosted` |
  |---|---|
  | 1 o 7 días | `week` |
  | 15 días | `week2` |
  | 30 días | `month` |

  Después, `accept()` de `run-search.ts` aplica la ventana exacta, como en los demás portales.
- **Fecha**: `metadata.postedAt` pasa por `parsePublished` (`src/domain/dates.ts`), que ya entiende "hace 3 días",
  "hace 19 horas" y "hace 1 semana". Si no lo entiende, la fecha queda aproximada.
- **Modalidades**: `runPlans` de `apify-common.ts` corre una vez para presencial/híbrido y otra para remoto.
  - **Presencial/híbrido**: `location` = la ubicación de la búsqueda.
  - **Remoto**: `keyword` = "<tema> remoto" y `location` = "México", como OCC con "home office".
- **Modalidad de cada vacante**: no viene como campo. Se deduce del texto del título y la descripción ("remoto",
  "híbrido", "home office"); si no aparece, queda "No especifica".
- **Tema**: `searchWithApify` ya filtra con `topicMatches`.

## R4. Sueldo anual a mensual

- **Decisión**: ampliar `meetsSalaryFloor` (`src/domain/salary.ts`) para que entienda sueldos anuales en pesos.
  - Reconoce "por año", "al año" y "anual".
  - Interpreta "k" como miles y "M" como millones.
  - Divide entre 12.
  - Ejemplo: "De $600 k a $900 k por año" queda en un máximo de 75,000 al mes.
  - En dólares, por hora o con otra unidad sigue "no comparable" y la vacante se conserva, como hoy.
- El texto original se guarda y se muestra sin cambios (FR-006).
- **Por qué**: es una función pura que ya usan todos los portales, y hoy trata "por año" como no comparable.

## R5. Bolsa de origen y enlaces

- **Bolsa** (`via`):
  - "a través de JobLeads" se guarda como "JobLeads": se quita "a través de" o "via".
  - Se guarda en la columna nueva `vacancies.via`. En los otros portales queda NULL.
- **Enlace principal**, según la clarificación 2:
  - Se toma el primer `applyLink` cuyo título nombre la misma bolsa que `via` ("Postularse en JobLeads"). Si no hay, el
    primero de la lista.
  - Se guarda absoluto: `https://www.google.com` + `/goto?url=…`.
- **Enlace de respaldo**, siempre y en la columna nueva `vacancies.fallback_link`:
  - `https://www.google.com/search?ibp=htl;jobs&q=` + "<título> <empresa>", codificado.
  - Si la vacante no trae ningún `applyLink`, este pasa a ser el enlace principal, marcado "buscar en Google"
    (clarificación 1). `fallback_link` queda entonces NULL para no repetirlo.
- **Duplicados**: `dedupeKey(empresa, título)` ya junta vacantes entre portales. Dentro de Google Empleos, una misma
  vacante puede llegar dos veces (por ejemplo, de la corrida de CDMX y de la de remoto); se junta por la misma llave.
  - Se agrega la regla `link` único por corrida que ya tiene `searchWithApify`.
  - La versión más completa se elige con `richness`, como hoy.
- **Riesgo**: el enlace `/goto` lleva un `gsessionid` y puede caducar. No se resuelve en el servidor (fuera de alcance);
  para eso está el respaldo.

## R6. Costo

- **Decisión**: `USD_PER_ITEM.google_jobs = 0.005` en `src/domain/apify-cost.ts`.
- Una búsqueda típica (un tema y dos modalidades) da 2 × 50 × 0.005 = US$0.50 de estimado. Es un techo: supone 50
  vacantes por corrida, y el actor nunca entrega más (`maxResults`).
- El gasto real en la prueba fue de unos US$0.02 por corrida de 23 vacantes. Por eso SC-004 pide que lo real nunca
  supere el estimado.
- El umbral de confirmación (`APIFY_CONFIRM_THRESHOLD`, 300 vacantes) no cambia.

## R7. Migración 008

- **Decisión**: la migración 008 corre con `foreignKeysOff`, igual que la 007.
  - `user_portal_selection` y `portal_health_events` apuntan a `portals` sin `ON DELETE`. Un `DROP TABLE` con las
    claves encendidas fallaría, o en otra versión borraría las filas hijas.
  - Reconstruye `portals`: el `CHECK` suma `google_jobs` y aparece la columna nueva `selected_by_default`.
  - Inserta `('google_jobs', 'Google Empleos', 1, 'apify', 0)`.
  - Agrega `vacancies.via` y `vacancies.fallback_link` con `ALTER TABLE … ADD COLUMN`, sin reconstruir.
- Al crear un usuario, `users.ts` ya no elige todos los activos, solo los activos con `selected_by_default = 1`
  (clarificación 3).
- **Orden**: Google Empleos va al final de la lista, después de LinkedIn. Se pone en el `CASE` de `portals.ts`.

## R8. Lo que no se toca

- La consola de avance y sus barras toman los portales de la búsqueda, así que Google Empleos sale solo con su nombre
  en `PORTAL_NAMES`.
- El ranking y la exportación usan las vacantes guardadas.
  - La exportación suma la columna "Vía" (FR-013).
  - En Excel y Sheets, el enlace es el principal.
