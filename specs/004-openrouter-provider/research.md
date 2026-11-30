# Research: OpenRouter como cuarto proveedor de IA

Fecha: 2026-11-30. Fuentes: la documentación pública de OpenRouter (openrouter.ai/docs, leída el 2026-11-30, índice en
`openrouter.ai/docs/llms.txt`): structured outputs, PDFs, errores, enrutamiento de proveedores, ZDR, límites y la
referencia de `GET /models/{author}/{slug}/endpoints` y `GET /endpoints/zdr`. No se reutiliza código de terceros.

Lo marcado **(verificar en T-real)** no está documentado con detalle y se confirma en la prueba con la cuenta real,
igual que la T067 de la 003.

## R1. Cliente: Chat Completions por `fetch`

- **Decisión**: adaptador propio `src/adapters/ai/openrouter.ts` con el `HttpClient` inyectado, base
  `https://openrouter.ai/api/v1` y `Authorization: Bearer <llave>`. Una sola llamada de escritura:
  `POST /chat/completions` sin `stream`, con encabezados opcionales `HTTP-Referer` (URL del sitio) y
  `X-OpenRouter-Title` ("Búsqueda de empleo").
- **Por qué**: Chat Completions es el formato estable de OpenRouter para todos los modelos; el mismo patrón que los
  otros tres adaptadores y cero dependencias (principio III).
- **Alternativas**: la Responses API de OpenRouter (beta, menos modelos); el SDK oficial (dependencia nueva sin
  ganancia).

## R2. Salida estricta

- **Decisión**: `response_format: { type: "json_schema", json_schema: { name, strict: true, schema } }` con los
  esquemas portables que ya usan los otros proveedores (`PORTABLE_RANKING_SCHEMA`, `POST_DRAFT_SCHEMA`, etc.) y
  `provider.require_parameters: true`, para que solo atiendan servidores que soportan `response_format`. La respuesta
  pasa por los mismos validadores (`validateRankingOutput`, `validatePostDraft`…). No se usa el plugin
  "response-healing": un JSON reparado no debe pasar por válido.
- **Por qué**: sin `require_parameters`, OpenRouter puede mandar la petición a un servidor que ignora el formato (FR-007).

## R3. Privacidad estricta en cada petición

- **Decisión**: cada petición lleva `provider: { zdr: true, data_collection: "deny", require_parameters: true,
  allow_fallbacks: true }`. `allow_fallbacks` solo cambia entre servidores que ya cumplen todo.
- **Riesgo**: la documentación dice que con `zdr: true` siguen siendo elegibles los servidores de "Safety Retention"
  (guardan unos días para revisar abusos, sin entrenar). Para excluirlos también, la decisión es:
  - Antes de cada petición se consulta `GET /endpoints/zdr` (lectura sin costo, en memoria por 1 hora).
  - Se toman los servidores del modelo con `safety_retention: false`. Como la lista ZDR identifica al modelo por su
    `model_id` interno (que puede no ser lo que escribió la persona), también se lee `GET /models/{slug}/endpoints`
    (sin costo, en memoria 1 hora) y se empareja por `model_id` y `tag`.
  - Se envían en `provider.only` (por su `tag`).
  - Si no queda ninguno, no se llama y el error es `model_unavailable` (sin servidores privados).
- **Si `GET /endpoints/zdr` no se puede leer** (401, 403, red o 5xx): la petición **no se envía**. Ese caso incluye
  que exija una llave de administración, lo que se verifica en T-real.
  - Con 401 o 403 el error es `model_unavailable`, con el mensaje "no pudimos confirmar servidores privados".
  - Con red o 5xx el error es `unavailable`.
  - No hay respaldo que relaje la regla (análisis I1, opción A, elegida por el usuario el 2026-11-30).
- **Por qué**: cumple la clarificación "no retienen ni entrenan" con lo más estricto que la API permite, y falla
  cerrado. Si en T-real resulta que una llave normal no puede leer la lista, OpenRouter no se podrá usar con esta regla
  y se vuelve a decidir con el usuario.

## R4. El CV en PDF, solo con lectura propia del modelo

- **Decisión**: el CV va como parte `{ type: "file", file: { filename: "cv.pdf", file_data: "data:application/pdf;base64,…" } }`
  junto al texto de instrucciones, con `plugins: [{ id: "file-parser", pdf: { engine: "native" } }]`. Al conectar se
  exige que el modelo tenga `"file"` en `architecture.input_modalities` (R5).
- **Riesgo**: la documentación no dice qué pasa si se fuerza `native` en un modelo sin lectura propia, ni permite
  apagar el lector. Por eso la validación al conectar es la barrera y, si al usarlo OpenRouter responde con un error
  de entrada, se mapea a `model_unavailable` (verificar en T-real).
- **Por qué**: clarificación 1. Sin `engine` OpenRouter usaría `mistral-ocr` (de pago) en modelos sin lectura propia,
  y `cloudflare-ai` pasa el CV por un tercero que la regla ZDR no cubre.
- **Alternativas**: extraer el texto en el portal (rechazada por el usuario); `cloudflare-ai` (tercero fuera de ZDR).

## R5. Validar llave y modelo sin gastar

- **Decisión**: dos lecturas al conectar o al cambiar el modelo, en este orden:
  1. `GET /key`: 200 significa que la llave sirve y 401 que no. No gasta saldo.
  2. `GET /models/{author}/{slug}/endpoints`, con la llave.
     - 404: "ese modelo no existe".
     - Del modelo se lee `architecture.input_modalities` (debe incluir `file`).
     - De cada servidor se lee `supported_parameters` (debe incluir `response_format` o `structured_outputs`).
     - Se cruza con `GET /endpoints/zdr` (R3) para saber si alguno cumple todo a la vez.
     - Si la lista ZDR responde 401 o 403, el resultado es `privacy_unverifiable` y no se guarda nada: el uso fallaría
       igual (R3).
- **Formato del identificador**: `autor/modelo` (más un sufijo `:variante` opcional), con letras, números, `.`, `-` y
  `_`, hasta 100 caracteres. Antes de validarlo se quitan los espacios de los extremos y se pasa a minúsculas, porque
  OpenRouter usa identificadores en minúsculas. Se rechaza `:free` antes de cualquier llamada (FR-005).
- **Resultado** `ModelCheck`: `ok`, `not_found`, `free`, `no_file_input`, `no_private_endpoint` (ninguno cumple
  privacidad + salida estricta), `privacy_unverifiable` (no se pudo leer la lista ZDR) y `unavailable` (red o 5xx).
  Cada uno tiene su mensaje (contrato).
- **Por qué**: cumple FR-002, FR-003 y SC-003 sin costo.

## R6. Modelo por persona: `AiCredential`

- **Decisión**:
  - Los métodos de `RankingProvider` y `StudioWriter` reciben `credential: AiCredential` (`{ apiKey, model? }`) en
    lugar de `apiKey: string`.
  - Claude, ChatGPT y Gemini ignoran `model` y siguen usando el del administrador.
  - OpenRouter exige `model`: si falta, `model_unavailable`.
  - `connections.preferredAi()` devuelve `{ provider, credential }`.
  - El modelo vive en una columna nueva `connections.model` (no es secreto; se muestra en Conectar).
- **Por qué**: hay unas 8 llamadas, todas pasan por `preferredAi()`; el compilador estricto encuentra cada una. Es la
  forma más simple de pasar un dato por persona sin inventar un proveedor por petición.
- **Alternativas**: guardar el modelo dentro del secreto cifrado (obliga a descifrar para mostrarlo); crear el
  adaptador en cada petición (rompe el mapa de proveedores que usan las pruebas).

## R7. Errores

| OpenRouter | Error del portal |
|---|---|
| 401 | `invalid_key` (la conexión queda vencida, como hoy) |
| 402; 403 con `metadata.limit_source` de presupuesto | `no_credit` |
| 403 por moderación o `error_type` `content_policy_violation`/`refusal`; `message.refusal` presente | `refused` |
| 404; 400 con `error_type` de modelo o de entrada de archivo; 503 "sin servidor que cumpla" | `model_unavailable` |
| 408, 429, 502, 5xx, red | `unavailable` (reintentos de `callWithRetries` con sus esperas fijas actuales; `Retry-After` no se usa) |
| 200 con `error` arriba o en `choices[0].error`; `finish_reason` `error` o `length`; sin `choices`; JSON inválido | `invalid_output`, salvo que el `error` interno traiga un código de la tabla |

- El 503 por requisitos se distingue de un 503 de caída por el mensaje o el `error_type` (verificar en T-real). Si no
  se distingue, se trata como `unavailable` y, tras los reintentos, el mensaje sugiere revisar el modelo.
- `httpErrorDetail` acepta un `error.code` numérico y lee `metadata.error_type` para el registro (FR-019).

## R8. Datos y migración 007

- **Decisión**: la migración 007 reconstruye tres tablas para sumar `openrouter` a sus `CHECK`:
  - `connections`: `tool` suma `ai_openrouter` y se agrega la columna `model TEXT`.
  - `cv_consents`: `provider` suma `openrouter`, conservando `purpose`.
  - `search_jobs`: `ranking_provider` suma `openrouter`.
  Copia todas las filas, recrea los índices y se prueba con datos de la 006 (SC-007). En producción va con snapshot
  del volumen antes de desplegar.

## R9. Consentimientos

- **Decisión**: entradas `openrouter` nuevas en `consent-texts.ts` y `studio-consent-texts.ts` con su propia versión
  (`2026-11-30.1`). No cambia la versión de los otros proveedores. El texto dice:
  - OpenRouter recibe la petición y la reenvía al proveedor del modelo elegido.
  - El portal exige servidores que no guardan ni entrenan (R3).
  - Si OpenRouter no encuentra uno así, no se envía nada.
  - OpenRouter puede guardar datos de uso (tokens y costo) sin el contenido.

## R10. Avisos generados desde la lista

- **Decisión**: una función `providerList()` en `ranking-provider.ts` arma "Claude, ChatGPT, Gemini u OpenRouter" desde
  `AI_PROVIDER_NAMES`, y los avisos de búsqueda y estudio la usan (FR-016).
- En la guía, los textos de cada proveedor siguen escritos a mano.

## R11. Prueba con la cuenta real (T-real)

- Con la llave de la persona (la escribe en Conectar quien es dueño de la cuenta) y su aprobación de gasto, se hacen tres cosas:
  - conectar un modelo que cumple y uno que no;
  - rankear una búsqueda pequeña;
  - pedir un borrador del estudio.
- Ahí se verifica lo marcado en R3, R4 y R7.
