# Contract: adaptador de OpenRouter

`createOpenRouterProvider({ http, siteUrl, report? })` devuelve
`RankingProvider & StudioWriter & ModelCatalog`. Las pruebas de contrato usan `FakeHttpClient` con respuestas de
ejemplo en `tests/fixtures/openrouter/` y comprueban, para cada método, el cuerpo exacto de la petición y el resultado.

## Puertos

```ts
interface AiCredential { readonly apiKey: string; readonly model?: string }

interface ModelCatalog {
  /** Solo lecturas sin costo: GET /key, GET /models/{id}/endpoints y GET /endpoints/zdr. */
  checkModel(apiKey: string, model: string): Promise<ModelCheck>;
}
```

- `validateKey(apiKey)` → `GET /key`. Responde true solo con 200.
- `rank`, `draftPost`, `nextQuestion`, `draftComments`, `draftReply` y `classifyPeople` reciben `AiCredential`. Si
  falta `model`, devuelven `{ ok: false, error: "model_unavailable" }` sin llamar a OpenRouter.

## Cuerpo de toda petición de escritura

```json
{
  "model": "<credential.model>",
  "messages": [{ "role": "user", "content": [ /* partes */ ] }],
  "response_format": { "type": "json_schema", "json_schema": { "name": "<nombre>", "strict": true, "schema": { } } },
  "provider": {
    "zdr": true,
    "data_collection": "deny",
    "require_parameters": true,
    "only": ["<tags sin safety_retention>"]
  }
}
```

- `provider.only` va siempre: los `tag` de los servidores del modelo (`GET /models/{author}/{slug}/endpoints`) con
  salida estricta que aparecen en `GET /endpoints/zdr` sin `safety_retention`, emparejados por `model_id` y `tag`. Las
  dos lecturas quedan en memoria 1 hora. Para `rank` el modelo además debe seguir leyendo archivos.
- Si la lista no se puede leer, no hay llamada:
  - con 401 o 403, el resultado es `model_unavailable`;
  - con red o 5xx, es `unavailable` (research R3).
- Si la lista existe pero queda vacía para el modelo, tampoco hay llamada y el resultado es `model_unavailable`.
- Nunca se envía `stream`, `publishNow` ni el plugin `response-healing`.
- Encabezados: `authorization: Bearer <llave>`, `content-type: application/json`, `http-referer: <siteUrl>`,
  `x-openrouter-title: Búsqueda de empleo`.

## Partes por método

| Método | `content` | `json_schema.name` | Esquema |
|---|---|---|---|
| `rank` | `{type:"file", file:{filename:"cv.pdf", file_data:"data:application/pdf;base64,…"}}` y `{type:"text", text: instrucciones}` | `rankings` | `PORTABLE_RANKING_SCHEMA` |
| `draftPost` | texto de `buildDraftInstructions` | `post_draft` | `POST_DRAFT_SCHEMA` |
| `nextQuestion` | texto de `buildInterviewInstructions` | `interview_question` | `INTERVIEW_SCHEMA` |
| `draftComments` | texto de `buildCommentsInstructions` | `post_comments` | `COMMENTS_SCHEMA` |
| `draftReply` | texto de `buildReplyInstructions` | `comment_reply` | `REPLY_SCHEMA` |
| `classifyPeople` | texto de `buildClassifyInstructions` | `people_classes` | `CLASSIFY_SCHEMA` |

`rank` agrega además `"plugins": [{ "id": "file-parser", "pdf": { "engine": "native" } }]`.

## Lectura de la respuesta

1. Si el estado no es 200, el error sale de la tabla de research R7.
2. Si es 200 y el cuerpo trae `error` arriba o en `choices[0].error`, el error sale de su `code` y su `error_type`.
3. Si `choices[0].message.refusal` es un texto que no está vacío, el resultado es `refused`.
4. Si `finish_reason` es distinto de `stop`, o no hay `choices`, el resultado es `invalid_output`.
5. Si no, `choices[0].message.content` es el texto. Pasa por `toOutcome`, `draftOutcome` y las demás funciones de
   `common.ts`, igual que en los otros adaptadores.

## `checkModel`

| Paso | Llamada | Resultado si falla |
|---|---|---|
| 0 | Se quitan los espacios y se pasa a minúsculas; se valida el formato (sin red); termina en `:free` | `free` (o error de formato en la validación del formulario) |
| 1 | `GET /models/{author}/{slug}/endpoints`, 404 | `not_found` |
| 2 | `data.architecture.input_modalities` sin `"file"` | `no_file_input` |
| 3 | Ningún servidor de `data.endpoints` con `response_format` o `structured_outputs` en `supported_parameters` que además esté en la lista ZDR sin `safety_retention` | `no_private_endpoint` |
| 3a | `GET /endpoints/zdr` responde 401 o 403 | `privacy_unverifiable` |
| — | Red caída o 5xx en cualquier paso | `unavailable` |
| — | Todo bien | `ok` |

El sufijo de variante (`:nitro`, `:floor`) no forma parte de la ruta `/models/{author}/{slug}` y se quita para
consultar.

## Registro (FR-019)

`report({ provider: "openrouter", status, type: metadata.error_type ?? code, message: "OpenRouter respondió con error {code}" })`.
No se copia el `message` de OpenRouter: la prueba de registros mostró que un error puede repetir lo enviado (el CV,
un borrador o el texto de otra persona), y el filtro del registro solo tapa llaves y correos. Nunca va la llave.
