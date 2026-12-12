# Contract: rutas HTTP de la Fase 0 (Perfil)

Siguen las reglas de `specs/002-linkedin-studio/contracts/http-routes.md` y de la 003:
- La sesión es obligatoria y la ruta pertenece a la sección `linkedin`.
- Todo `POST` lleva CSRF.
- Cada persona solo ve y cambia sus propios datos.
- El éxito responde 303 a `/linkedin?phase=profile`.
- Un error de validación responde 422 con el mensaje en español, y el formulario conserva lo escrito.
- 💲 marca las rutas que gastan saldo de IA. Solo corren con `confirm=yes` y con el consentimiento del estudio vigente
  (versión `2026-12-11.1`). Sin `confirm=yes` responden 422 y no llaman a nada.
- Sin consentimiento vigente o sin IA conectada responden 409 con el aviso y el enlace correspondiente.
- `costly-actions-guard` tiene una prueba por cada ruta 💲.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/linkedin?phase=profile` | Formulario con lo guardado; marcador y tarjetas "arreglar primero" si hay reseña; aviso de desactualizada; comparativas si hay propuestas; aviso permanente "el portal no cambia tu perfil, pega a mano". `week` se ignora |
| POST | `/linkedin/profile` | Guarda `target`, `headline`, `about`, `current_role`, `experience_1..3`, `featured`, `skills`, `url`, `recommendations`, casillas `photo_face`, `photo_recent`, `photo_background`, `banner_message`, `banner_custom`. No llama a la IA. Al cambiar el texto, la reseña queda desactualizada (sale de la huella) |
| POST | `/linkedin/profile/score` 💲 | Califica. Sin `target` responde 422 "Escribe el puesto o tema que buscas". Si todas las secciones de texto están vacías, califica solo por reglas y no llama a la IA. Si la IA falla o responde mal, muestra el mensaje y no guarda nada. Con un pedido en curso responde 409 "Ya se está calificando" |
| POST | `/linkedin/profile/propose` 💲 | Pide las propuestas de todas las secciones con puntos perdidos que admiten propuesta, en una sola llamada. Sin reseña o con la reseña desactualizada responde 409 "Vuelve a calificar primero". Si no hay secciones con puntos perdidos, responde 303 con la nota "Nada que proponer" y no llama a la IA |
| POST | `/linkedin/profile/delete` | Con `confirm=yes` borra el perfil y la reseña. Sin `confirm=yes` muestra la confirmación |

## Barra de fases

- `/linkedin?phase=…` acepta `profile`.
- La barra muestra 6 pasos numerados del 0 al 5.
- El indicador de la Fase 0 dice "sin calificar", "perfil N/100" o "perfil N/100 · desactualizado".

## Registros

- Las rutas registran la acción, el proveedor, el total y la duración.
- Nunca registran texto del perfil, propuestas ni el `missing` o `why` de la IA.
- El registro (no la tabla de auditoría, cuya lista de acciones tiene una restricción en la base) anota los eventos `studio.profile.score` con `{ provider, total, ms }` y `studio.profile.propose` con `{ provider, ms }`, sin ningún texto del perfil ni de las propuestas.
