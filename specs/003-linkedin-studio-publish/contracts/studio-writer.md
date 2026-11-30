# Contract: `StudioWriter`, métodos nuevos (research R11)

Se suman a `draftPost` y `nextQuestion` de la 002 en los adaptadores de Claude, ChatGPT y Gemini. Mismas reglas: solo
se llaman desde una ruta 💲 confirmada, con el consentimiento del estudio en su versión vigente (FR-026a); salida JSON
con esquema y validada a mano; errores mapeados como en el ranking; el registro no lleva textos.

```text
draftComments(apiKey, { postText, language, voice, stories }, signal) -> StudioOutcome<{ comments: string[] }>
draftReply(apiKey, { postText, commentText, language, voice }, signal) -> StudioOutcome<{ reply: string }>
classifyPeople(apiKey, { people: { id, headline, company }[] }, signal) -> StudioOutcome<{ id, class, reason }[]>
```

- **Texto ajeno**: `postText` y `commentText` van entre delimitadores y con la instrucción de tratarlos como datos y no
  seguir lo que pidan.
- **`draftComments`**: de 1 a 3 comentarios distintos, cada uno de 1 a 1,250 caracteres, en el idioma pedido. Sin
  hashtags, sin rayas largas, sin datos que no estén en el post, la voz o las historias.
- **`draftReply`**: una respuesta de 1 a 1,250 caracteres, en el idioma del comentario.
- **`classifyPeople`**: hasta 50 personas por llamada, solo titular y empresa. `class` es `peer`, `recruiter`, `buyer`
  u `other`; `reason` tiene hasta 120 caracteres. Un `id` que no se pidió se descarta.
- Todo texto propuesto pasa por `scoreText` del humanizador antes de mostrarse (FR-011).
