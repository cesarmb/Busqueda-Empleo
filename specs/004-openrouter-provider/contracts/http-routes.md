# Contract: rutas HTTP de OpenRouter

Mismas reglas que `specs/001-job-search-portal/contracts/http-routes.md`:
- sesión obligatoria y sección `connect`;
- CSRF en todo `POST`;
- éxito → 303 a `/connect`;
- validación → 422 con el mensaje.

Ninguna ruta de esta funcionalidad gasta saldo: validar la llave y el modelo usa solo lecturas sin costo (research
R5).

## Conectar

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/connect` | connect | Suma la tarjeta "OpenRouter" con estado, últimos 4 caracteres de la llave, modelo y su guía |
| POST | `/connect/ai/:provider` | connect | `provider` suma `openrouter`; para él se piden `key` y `model`; se valida el modelo antes de guardar (FR-002, FR-003) |
| POST | `/connect/ai/openrouter/model` | connect | `model`: cambia solo el modelo de la conexión vigente, con la misma validación; 409 si no hay conexión (FR-004) |

`POST /connect/ai/preferred` y `POST /connect/:tool/disconnect` (`tool=ai_openrouter`) se usan sin cambios.

## Mensajes (422) al conectar o cambiar el modelo

| Resultado | Mensaje |
|---|---|
| llave rechazada | "OpenRouter rechazó tu llave. Revisa que la copiaste completa." |
| `model` vacío o mal escrito | "Escribe el modelo como aparece en OpenRouter, por ejemplo autor/modelo." |
| `free` | "Los modelos gratuitos de OpenRouter no se aceptan: pueden guardar lo que envías. Elige uno de pago." |
| `not_found` | "Ese modelo no existe en OpenRouter; revisa cómo lo escribiste." |
| `no_file_input` | "Ese modelo no lee PDF por sí mismo, y el portal no manda tu CV por lectores intermedios. Elige otro." |
| `no_private_endpoint` | "Ese modelo no tiene servidores que cumplan la privacidad del portal (no guardar ni entrenar con tus datos) y la respuesta estricta. Elige otro." |
| `privacy_unverifiable` | "No pudimos confirmar con OpenRouter qué servidores no guardan tus datos, y sin eso el portal no envía nada. Revisa la privacidad de tu cuenta de OpenRouter o intenta más tarde." |
| `unavailable` | "OpenRouter no respondió. Intenta en unos minutos; no se guardó nada." (503) |

## Rutas que gastan (sin cambios)

Las rutas 💲 de la 002 y la 003 (ranking, borrador, entrevista, comentarios, respuesta y clasificación) aceptan
OpenRouter como IA preferida sin cambiar su contrato.
- `costly-actions-guard.test.ts` suma un caso con OpenRouter como única IA: sin `confirm=yes` no llega ninguna
  petición a `openrouter.ai` (SC-004).
- La lista de hosts externos de esa prueba suma `openrouter.ai`.
