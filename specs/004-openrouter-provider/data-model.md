# Data Model: OpenRouter como cuarto proveedor de IA

Misma SQLite. Una migración, **007_openrouter**, que solo amplía restricciones y agrega una columna. No hay tablas
nuevas.

## Migración 007

SQLite no cambia un `CHECK` en su lugar. Por eso cada tabla se reconstruye: se crea `*_new`, se copian las filas, se
borra la vieja, se renombra y se recrean los índices, todo dentro de la transacción del migrador, como en la 006.

### `connections`

| Columna | Cambio |
|---|---|
| `tool` | `CHECK (tool IN ('google_sheets', 'apify', 'ai_anthropic', 'ai_openai', 'ai_gemini', 'ai_openrouter', 'publora'))` |
| `model` | **Nueva**, `TEXT NULL`. Solo para `ai_openrouter`, donde es obligatoria. Identificador del modelo, sin secreto, hasta 100 caracteres, validado por `validateOpenRouterModel` (research R5) |

- Se recrean `UNIQUE (user_id, tool)` y el índice `connections_one_preferred`.
- Las filas existentes quedan con `model = NULL`.

### `cv_consents`

| Columna | Cambio |
|---|---|
| `provider` | `CHECK (provider IN ('anthropic', 'openai', 'gemini', 'openrouter'))` |
| `purpose` | Se conserva: `'ranking'` o `'studio'`, con `DEFAULT 'ranking'` |

Se recrea el índice `cv_consents_user(user_id, provider, purpose)`.

### `search_jobs`

| Columna | Cambio |
|---|---|
| `ranking_provider` | `CHECK (ranking_provider IS NULL OR ranking_provider IN ('anthropic', 'openai', 'gemini', 'openrouter'))` |

Se recrean sus índices.

**Cuidado**: dos tablas de la 001 apuntan a `search_jobs` con `ON DELETE CASCADE`. Si se hace `DROP TABLE` con
`foreign_keys = ON`, SQLite borra en cascada todas las vacantes y resultados. Para evitarlo:
- El migrador (`src/storage/db.ts`) gana una opción por migración, `foreignKeysOff: true`. Con ella hace
  `PRAGMA foreign_keys = OFF` **antes** del `BEGIN`, porque dentro de una transacción ese PRAGMA no hace nada.
- Al terminar corre `PRAGMA foreign_key_check`: si algo queda roto, deshace todo.
- Después vuelve a poner `foreign_keys = ON`.
- La prueba de la migración crea búsquedas con vacantes y resultados en la 006, migra y comprueba que siguen todas
  (SC-007).

## Tipos del dominio

- `AiProvider = "anthropic" | "openai" | "gemini" | "openrouter"`; `AI_PROVIDER_NAMES.openrouter = "OpenRouter"`.
- `AiCredential { readonly apiKey: string; readonly model?: string }`, que reciben todos los métodos de los proveedores
  (research R6).
- `ConnectionTool` suma `ai_openrouter`. `ConnectionInfo` suma `model: string | null`.
- `ModelCheck = "ok" | "not_found" | "free" | "no_file_input" | "no_private_endpoint" | "privacy_unverifiable" | "unavailable"`.

## Repositorio `connections`

- `saveAiKey(userId, provider, apiKey, model?)`: para `openrouter` exige `model`.
- `setModel(userId, model)`: cambia solo el modelo de `ai_openrouter` vigente y devuelve false si no hay conexión.
- `preferredAi(userId)` devuelve `{ provider, credential: { apiKey, model? } }`.
- `remove` borra la fila completa, con llave y modelo.

## Reglas

- Una conexión `ai_openrouter` sin `model` no se puede crear: la valida el repositorio y la prueba de la migración.
- El modelo nunca va a los registros técnicos junto con la llave. Sí puede ir solo, como dato de diagnóstico.
- Retención: igual que las demás conexiones. Se borra al desconectar o al eliminar la cuenta.
