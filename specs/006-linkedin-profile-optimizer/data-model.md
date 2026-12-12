# Data Model: Fase 0, Optimizador de Perfil

## Rúbrica (código, `profile-rubric.ts`)

Es fija; no se guarda en la base.

| id | Nombre visible | Máx. | Cómo se califica | Sección con propuesta |
|---|---|---|---|---|
| `headline` | Titular | 14 | IA | sí (220) |
| `about_open` | Apertura del acerca de | 10 | IA | sí, junto con `about_body` (2,600) |
| `about_body` | Cuerpo del acerca de | 10 | IA | (misma propuesta del acerca de) |
| `current_role` | Puesto actual | 10 | IA | sí (2,000) |
| `experience` | Experiencias recientes | 10 | IA | sí, una por experiencia (2,000 c/u) |
| `featured` | Destacados | 8 | IA | sí (500) |
| `skills` | Aptitudes | 8 | IA | sí (1,000) |
| `target_fit` | Coherencia con tu objetivo | 8 | IA | no (se refleja en las demás) |
| `recommendations` | Recomendaciones | 6 | IA | no (consejo en la tarjeta) |
| `photo` | Foto | 6 | casillas (3 × 2) | no |
| `banner` | Banner | 6 | casillas (2 × 3) | no |
| `custom_url` | URL personalizada | 4 | regla | no |

- **Suma**: 100. Una prueba unitaria lo comprueba.
- **Campos de cada criterio**: además de los de la tabla, `fullMarks` (qué pide para la calificación completa) y `why`
  (por qué importa), ambos en español.
- **Secciones vacías**: un criterio que califica la IA y no tiene texto vale 0 sin preguntarle a la IA, y su tarjeta dice
  "No pegaste esta sección". Si todas están vacías, no se llama a la IA.

## `studio_profiles` (migración 009)

| Columna | Tipo | Regla |
|---|---|---|
| `user_id` | INTEGER PK, FK `users(id)` ON DELETE CASCADE | una fila por persona |
| `data_enc` | TEXT NOT NULL | JSON cifrado con el `Cipher` (ver abajo) |
| `updated_at` | TEXT NOT NULL | ISO del reloj |

El JSON de `data_enc` (`ProfileInput`) tiene estos campos:
- `target`: el puesto o tema que busca, de 0 a 200 caracteres (obligatorio para calificar);
- `headline`: hasta 300;
- `about`: hasta 3,000;
- `currentRole`: hasta 2,500;
- `experiences`: hasta 3 elementos, de hasta 2,500 cada uno;
- `featured`: hasta 1,000;
- `skills`: hasta 1,500;
- `url`: hasta 200;
- `recommendations`: hasta 4,000;
- `photo`: `{ face, recent, background }`, todos booleanos;
- `banner`: `{ message, custom }`, booleanos.

Validación (`validateProfileInput`):
- recorta espacios;
- quita caracteres de control salvo saltos de línea;
- si algo excede su límite, devuelve el error en español de ese campo y no guarda nada.

## `studio_profile_reviews` (migración 009)

| Columna | Tipo | Regla |
|---|---|---|
| `user_id` | INTEGER PK, FK `users(id)` ON DELETE CASCADE | una por persona |
| `profile_hash` | TEXT NOT NULL | SHA-256 de `data_enc` descifrado y normalizado al calificar |
| `total` | INTEGER NOT NULL CHECK (0..100) | suma de los 12 |
| `previous_total` | INTEGER NULL | el total de la reseña anterior, para mostrar el avance |
| `provider` | TEXT NOT NULL | proveedor usado |
| `scored_at` | TEXT NOT NULL | |
| `criteria_enc` | TEXT NOT NULL | JSON cifrado: los 12 `{ id, points, missing, why }` |
| `proposals_enc` | TEXT NULL | JSON cifrado: `[{ section, current, text, humanScore, error? }]`; NULL si no se ha propuesto |
| `proposed_at` | TEXT NULL | |

### Estados de la reseña

```text
sin reseña ──Calificar──▶ calificada ──Proponer cambios──▶ con propuestas
     ▲                        │  ▲                               │
     │                        │  └──────── Calificar de nuevo ───┤  (borra las propuestas)
     └──────── Borrar ────────┴──────────────────────────────────┘
desactualizada = profile_hash ≠ huella del perfil actual
```

- Mientras la reseña está desactualizada, "Proponer cambios" está deshabilitado y pide volver a calificar.
- Calificar de nuevo:
  - mueve el `total` a `previous_total`;
  - reemplaza los criterios;
  - pone `proposals_enc` en NULL.
- Borrar elimina las filas de ambas tablas.

## Tipos de dominio

- `ProfileCriterionScore { id, points, missing, why }`
- `ProfileReview { total, previousTotal, criteria (orden de la rúbrica), stale, provider, scoredAt, proposals? }`
- `fixFirst(criteria)`: ordena por puntos perdidos (`max - points`) de mayor a menor; en un empate gana el orden de la
  rúbrica.
- `ProfileProposal { section: "headline" | "about" | "current_role" | "experience_1..3" | "featured" | "skills",
  current, text, humanScore, error? }`
