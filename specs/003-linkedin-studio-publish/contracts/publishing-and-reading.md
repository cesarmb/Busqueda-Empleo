# Contract: puertos de publicación (Publora) y de lectura (Apify)

Los dos puertos viven en `src/domain/studio/` y los implementan adaptadores en `src/adapters/`. El dominio y las rutas
solo conocen el puerto; las pruebas usan versiones falsas que cuentan llamadas.

## `PublishingService` (Publora, research R1–R5)

```text
accounts(apiKey, signal)                                  -> Outcome<Account[]>
schedule(apiKey, { platformId, content, scheduledAtUtc, idempotencyKey }, signal) -> Outcome<{ postGroupId }>
reschedule(apiKey, postGroupId, scheduledAtUtc, signal)   -> Outcome<void>
status(apiKey, postGroupId, signal)                       -> Outcome<PostStatus>
cancel(apiKey, postGroupId, signal)                       -> Outcome<"cancelled" | "already_published">
comment(apiKey, { platformId, postUrn, message, parentCommentUrn? }, signal) -> Outcome<{ commentUrn }>
statistics(apiKey, { platformId, postUrn }, signal)       -> Outcome<Metrics>
```

- `Account` = `{ platformId: "linkedin-…", name, tokenStatus }`; solo se devuelven las de LinkedIn.
- `PostStatus` = `{ state: "scheduled" | "published" | "failed" | "draft", postUrn?, permalink?, publishedAt?, reason? }`.
  `partially_published` cuenta como `published` (una sola plataforma).
- `cancel` lee el estado antes de borrar y nunca borra un grupo publicado (R4).
- `schedule` siempre manda `scheduledTime` y nunca `publishNow` (FR-006). La prueba de contrato revisa el cuerpo.
- `comment` rechaza en el adaptador un `message` de más de 1,250 caracteres sin llamar.
- `Metrics` = `{ impressions?, membersReached?, reactions?, comments?, reshares? }`.

**Errores** (`Outcome` con `error`): `invalid_key`, `account_missing`, `limit_reached` (con `limit`, `used`,
`until?`), `horizon` (con `maxDate`), `not_editable`, `rate_limited` (con `retryAfter?`), `unavailable`. El detalle
para el registro lleva el estado HTTP y el código, nunca la llave ni el texto.

## `LinkedInReader` (Apify, research R7–R8)

```text
post(token, postUrl, signal)                    -> Outcome<{ text, authorName, postUrn, reactions?, comments?, reshares? }>
recentPosts(token, profileUrl, max<=10, signal) -> Outcome<{ postUrl, postUrn, text, postedAt }[]>
comments(token, postUrn, max<=100, signal)      -> Outcome<ReceivedComment[]>
engagers(token, postUrl, max<=50 por tipo, signal) -> Outcome<Engager[]>
estimate(call, maxItems)                        -> { usd }   // puro; precio por resultado fijado con su fecha
```

- `ReceivedComment` = `{ commentUrn, authorName, authorHeadline, authorUrl, text, commentedAt, hasReplyFromOwner }`.
- `Engager` = `{ name, headline, company?, profileUrl, kind: "liker" | "commenter" | "both" }`; uno que reaccionó y
  comentó se junta en `both`.
- Cada resultado se valida a mano (`src/validation/studio-reader.ts`); lo que no tiene la forma esperada se descarta y
  se cuenta en el registro sin su contenido.
- Errores: `expired` (token), `failed`, `unavailable`, `not_found` (post privado o borrado).

## Pruebas de contrato

`tests/contract/publora.test.ts` y `tests/contract/apify-linkedin.test.ts` con `FakeHttpClient` y respuestas de ejemplo
de la documentación y de la tienda: rutas, encabezados (`x-publora-key`; `Authorization: Bearer` en Apify, nunca en la
URL), cuerpos y mapeo de cada error.
