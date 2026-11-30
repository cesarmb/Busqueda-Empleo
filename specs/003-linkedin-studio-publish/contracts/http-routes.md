# Contract: rutas HTTP nuevas del estudio (segunda entrega)

Mismas reglas que `specs/002-linkedin-studio/contracts/http-routes.md`: sesión obligatoria, sección `linkedin`, CSRF
en todo `POST`, solo datos propios (un id ajeno → 404), éxito → 303 a la pantalla con la fase y el elemento abiertos,
validación → 422 con el mensaje.

Marcas:
- 💲 gasta saldo (IA o Apify) y solo corre con la confirmación de esa petición.
- 📣 publica algo visible para terceros. Exige además la sección `linkedin_publish` (sin ella → 403) y el servicio de
  publicación conectado (sin él → 409 con el enlace a Conectar).

Una petición 💲 sin el campo `confirm=yes`, o una 📣 sin él, responde 422 y no llama a nada. Hay una prueba por ruta
de que sin confirmación no hay llamada (FR-026, SC-001).

## Conectar

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/connect/publora` | Guarda la llave cifrada tras validarla con `GET /platform-connections` (FR-001). Requiere `linkedin_publish` |
| POST | `/connect/publora/account` | Elige la cuenta de LinkedIn (`platformId`) entre las de la llave (FR-002) |

Para retirar la llave se usa la ruta de siempre, `POST /connect/:tool/disconnect` con `tool=publora`; las programaciones
vigentes siguen en Publora.

## Programar (historia 1)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/linkedin?phase=quality&draft=:id&schedule=1` | Pantalla de confirmación: texto exacto, cuenta, fecha y hora propuestas (FR-004, FR-005) |
| POST | `/linkedin/drafts/:id/schedule` 📣 | `date`, `time` (hora de México) y `confirm=yes`. Solo un borrador aprobado; ≥ 10 min en el futuro (FR-003, FR-006) |
| POST | `/linkedin/drafts/:id/reschedule` 📣 | Nueva `date`/`time` con `confirm=yes`, solo si sigue `scheduled` (FR-007) |
| POST | `/linkedin/drafts/:id/unschedule` 📣 | Cancela tras comprobar que no salió (research R4); el borrador vuelve a Aprobado |

## Comunidad (historia 2)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/linkedin?phase=community&week=…` | Cuentas del plan, interacciones de la semana, comentarios recibidos (FR-010) |
| POST | `/linkedin/community/fetch-post` 💲 | `url`: trae el texto del post con Apify (FR-012, research R7) |
| POST | `/linkedin/community/account-posts` 💲 | `account`: trae hasta 10 posts recientes de una cuenta del plan (FR-012) |
| POST | `/linkedin/community/draft` 💲 | `url`, `sourceText` (pegado o traído), `account?`: la IA propone de 1 a 3 comentarios (FR-011) |
| POST | `/linkedin/interactions/:id/publish` 📣 | `choice`, `text` editado, `reason?` si queda bajo el umbral, `confirm=yes` (FR-013) |
| POST | `/linkedin/interactions/:id/done` | Modo copiar y pegar: marca la interacción como hecha (FR-013a) |
| POST | `/linkedin/drafts/:id/comments` 💲 | Trae los comentarios recibidos del post con Apify (FR-014) |
| POST | `/linkedin/received/:id/reply` 💲 | La IA propone una respuesta (FR-014) |
| POST | `/linkedin/goal` | `goal` entre 1 y 100 (FR-016) |

Publicar una respuesta usa `/linkedin/interactions/:id/publish` 📣 con `kind=reply` (FR-015).

## Métricas (historia 3)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/linkedin?phase=metrics&week=…` | Por post, total de la semana y comparación por fórmula y tipo de contenido (FR-019) |
| POST | `/linkedin/drafts/:id/metrics` | Lectura sin costo con Publora; la tarjeta pasa a Medido (FR-017) |
| POST | `/linkedin/drafts/:id/metrics/apify` 💲 | Respaldo con costo, si Publora no dio los datos (FR-018) |

## Quién interactuó (historia 4)

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/linkedin/drafts/:id/engagers` 💲 | Trae quién reaccionó y comentó con Apify y los clasifica con reglas (FR-021, FR-022) |
| POST | `/linkedin/engagers/:id/class` | Corrige la clasificación (`class`); queda `source=user` (FR-022) |
| POST | `/linkedin/drafts/:id/engagers/classify` 💲 | La IA clasifica los "sin clasificar", con consentimiento del estudio vigente (FR-023) |
| POST | `/linkedin/engagers/:id/to-plan` | Lo agrega a las cuentas de la semana siguiente si cabe en su grupo (FR-025) |

## Respuestas de error del servicio de publicación

| Respuesta de Publora | Lo que ve la persona | HTTP |
|---|---|---|
| 401 | "Tu llave de Publora ya no sirve. Vuelve a conectarla en Conectar." La conexión queda vencida | 409 |
| 403 `SCHEDULE_HORIZON_REACHED` | "Tu plan de Publora permite programar hasta el {maxScheduledDate}." | 422 |
| 403 `SCHEDULED_POST_LIMIT_REACHED` o `POST_LIMIT_REACHED` | "Llegaste al límite de tu plan de Publora ({used} de {limit})." | 422 |
| 404 `LinkedIn connection not found` | "Tu cuenta de LinkedIn ya no está conectada en Publora." | 409 |
| 429 `LINKEDIN_RATE_LIMITED` | "LinkedIn pidió esperar; intenta en {retryAfter}." | 503 |
| 5xx o red | "Publora no respondió. Tu borrador sigue aprobado y sin programar." | 503 |
