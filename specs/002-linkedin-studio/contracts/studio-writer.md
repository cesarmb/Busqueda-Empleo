# Contract: puerto `StudioWriter` (IA del estudio)

Puerto de dominio que implementan los adaptadores de Claude, ChatGPT y Gemini (research R2). Lo llaman solo las rutas
💲 de `http-routes.md`, después de verificar sesión, sección, CSRF y consentimiento del estudio vigente.

## Operaciones

```text
draftPost(apiKey, request, signal) -> StudioOutcome<PostDraft>
nextQuestion(apiKey, request, signal) -> StudioOutcome<InterviewQuestion>
```

### `draftPost`
- **Entrada**: `idea` (≤ 2,000), `formula` (id, nombre, plantilla y trampa), `language` (`es` | `en`), `voice` (perfil o
  vacío), `stories` (hasta 12 historias, las más recientes o las que la persona marcó), `maxLength` = 3,000.
- **Instrucciones fijas al modelo**: escribir en el idioma pedido y en la voz dada; usar solo datos de la idea, la voz
  y las historias; no inventar números, empresas, cargos ni resultados; sin rayas largas; sin hashtags salvo que la idea
  los traiga; devolver exactamente el JSON del esquema.
- **Salida válida** (`PostDraft`): `{ "hooks": [h1, h2, h3], "body": string }`, cada gancho de 1 a 300 caracteres y
  `body` de 1 a 2,700 caracteres (el gancho elegido + el cuerpo caben en 3,000).

### `nextQuestion`
- **Entrada**: `language`, `voice`, temas ya cubiertos (los `topic` de las historias) y las últimas 5 preguntas hechas.
- **Salida válida** (`InterviewQuestion`): `{ "topic": "role" | "number" | "turning_point" | "lesson" | "position" |
  "other", "question": string (10–500) }`, distinta de las últimas 5.

## Resultado

```text
StudioOutcome<T> = { ok: true, value: T } | { ok: false, error: RankingError }
```

`RankingError` es el mismo de la 001 (`invalid_key`, `no_credit`, `refused`, `unavailable`, `invalid_output`,
`model_unavailable`) y usa los mismos mensajes al usuario; `invalid_key` marca la conexión como caducada.

## Reglas

- Una llamada por acción del usuario; sin reintentos automáticos que gasten saldo de más, salvo los de "no disponible"
  (503, red) ya acordados para el ranking: dos reintentos con 5 s y 15 s.
- Límite por llamada: `CALL_TIMEOUT_MS` (4 min 40 s); al vencer, `unavailable`.
- La salida se valida en `src/validation/studio-output.ts`; si no cumple, `invalid_output` y no se guarda nada.
- El detalle técnico de los errores va al registro sin la llave ni el contenido (voz, historias, idea o borrador).
