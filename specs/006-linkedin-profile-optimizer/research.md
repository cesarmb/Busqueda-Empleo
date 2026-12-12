# Research: Fase 0, Optimizador de Perfil de LinkedIn

## R1. Rúbrica propia y licencias

- **Decision**: la rúbrica vive en `src/domain/studio/profile-rubric.ts`, escrita en español con criterios propios: 12
  criterios, 100 puntos, con los pesos confirmados en la spec. De la skill `li-profile` no se toma nada: no tiene
  licencia. De `linkedin-profile-optimizer` (MIT, Sergey Bulaev) se toman solo ideas generales: el titular como "qué
  haces · para quién · qué resultado", la apertura del acerca de, logros con números en la experiencia y destacados con
  pruebas. Esas ideas llevan atribución en el encabezado del archivo y en la sección "Atribución" del README, igual que
  las fórmulas de gancho.
- **Rationale**: la constitución 1.1.0 exige una licencia compatible y atribución, o reescribir; aquí se hacen ambas.
- **Alternatives considered**: copiar `rubric.json` de li-profile (rechazado: no tiene licencia); traducir los nueve
  componentes de linkedin-profile-optimizer (rechazado: no cumple los 12 criterios confirmados y el texto sería casi
  copia).

## R2. Quién califica cada criterio

- **Decision**:
  - **Por reglas, sin IA**:
    - foto (6) y banner (6) por las casillas;
    - URL personalizada (4): si coincide con `linkedin.com/in/<id>` y el id no termina en un sufijo numérico o
      hexadecimal de 6 o más caracteres;
    - cualquier sección vacía vale 0.
  - **Con IA, en una sola llamada**: los 9 criterios de texto restantes, con el objetivo de la persona como referencia.
- **Rationale**: lo que se puede medir sin IA no se cobra. Una sola llamada mantiene coherente la calificación.
- **Alternatives considered**: calificar todo con IA (rechazado: la IA no ve la foto y cobraría por reglas triviales);
  una llamada por criterio (rechazado: 9 veces el costo).

### Casillas de foto y banner

- **Foto**: 2 puntos por cada casilla marcada.
  - "Se ve mi cara, ocupa la mayor parte del recuadro".
  - "Es de los últimos dos años".
  - "El fondo no distrae".
- **Banner**: 3 puntos por cada casilla marcada.
  - "Tiene una frase que dice qué hago o para quién".
  - "No es el fondo por defecto ni una foto genérica".

## R3. Forma de la respuesta de la IA y validación

- **Decision**: nuevos métodos del puerto `StudioWriter`, implementados en los 4 adaptadores (Claude, ChatGPT, Gemini y
  OpenRouter) con salida JSON estricta, igual que `draftComments`:
  - `scoreProfile(credential, ProfileScoreRequest, signal)` devuelve
    `{ criteria: [{ id, points, missing, why }] }`;
  - `proposeProfile(credential, ProfileProposalRequest, signal)` devuelve `{ proposals: [{ section, text }] }`.
- **Validación en el dominio**, con `validateScore`:
  - deben estar exactamente los 9 ids que califica la IA, sin repetidos;
  - los puntos son enteros entre 0 y el máximo;
  - `missing` y `why` tienen 1 a 300 caracteres;
  - si algo falla, se rechaza todo (FR-008).
- **Total**: lo calcula el portal sumando los 12 criterios; nunca se toma de la IA.
- **Rationale**: es el patrón de `toOutcome` y `commentsOutcome`; la IA puede inventar números y el portal no le cree.
- **Alternatives considered**: aceptar la respuesta parcial (rechazado por FR-008).

## R4. Texto del perfil como dato, no como instrucción

- **Decision**: las secciones pegadas van entre delimitadores y marcadas como texto de la persona que se evalúa, igual
  que el texto ajeno en 003 (research R7). Las instrucciones dicen que se ignore cualquier orden dentro del perfil.
- **Rationale**: el perfil puede traer texto copiado de otros lados.

## R5. Propuestas: voz, idioma, límites y humanizador

- **Decision**:
  - Una llamada con `proposeProfile` recibe:
    - el objetivo;
    - las secciones con puntos perdidos, con su texto actual y lo que les falta;
    - la voz guardada (`Voice` o null);
    - hasta 12 historias del Story Bank, para dar datos concretos.
  - Después, cada propuesta pasa por:
    - `cleanMechanical`, que quita caracteres invisibles y guiones largos;
    - el idioma con `detectLanguage` sobre el texto actual;
    - el límite de su sección: si la IA lo excede, la propuesta se rechaza y la sección dice "la IA se pasó del límite;
      vuelve a proponer", sin recortar a ciegas;
    - la puntuación del humanizador: `scoreComment` para las secciones cortas (titular, puesto, aptitudes) y la de
      posts (`scoreText` de `score.ts`) para acerca de y experiencias; se muestra junto a la propuesta.
- **Límites de LinkedIn**:

| Sección | Caracteres |
|---|---|
| Titular | 220 |
| Acerca de | 2,600 |
| Puesto actual (título más descripción) | 2,000 |
| Cada experiencia | 2,000 |
| Destacados (descripción) | 500 |
| Aptitudes (lista separada por comas) | 1,000 |
| Recomendaciones | 3,000, solo se califican y no llevan propuesta |

- **Secciones sin propuesta**: la URL, la foto, el banner y las recomendaciones (las escribe otra persona). La tarjeta
  da el consejo de qué hacer.
- **Rationale**: FR-010 y SC-004. Recortar cambiaría el sentido del texto.

## R6. Consentimiento

- **Decision**: el texto común del consentimiento del estudio suma "las secciones de tu perfil de LinkedIn que pegues y
  el puesto que buscas". La versión pasa a `2026-12-11.1` en los 4 proveedores. Como en la 003 (FR-026a), las
  aceptaciones viejas dejan de valer y la persona vuelve a aceptar una vez.
- **Rationale**: el consentimiento debe nombrar lo que se envía.
- **Alternatives considered**: un consentimiento nuevo solo para el perfil (rechazado: más fricción y otra tabla, para
  la misma IA y la misma llave).

## R7. Ubicación en la barra y semana

- **Decision**: `StudioPhase` suma `"profile"` al inicio de `STUDIO_PHASES`. La barra numera desde 0
  (`step(p, i)`), así que Estrategia sigue siendo 1. La fase por omisión al abrir `/linkedin` sigue siendo
  `strategy`, para no cambiar la entrada de quien ya usa el estudio. La Fase 0 ignora `week`.
- **Rationale**: FR-001 y US3 sin romper los enlaces existentes.

## R8. Copiar bloque

- **Decision**: un módulo de cliente nuevo, `src/client/copy-block.ts`, más su modelo puro:
  - los botones `[data-copy-target]` copian el texto del `<pre>`/`<output>` que apuntan, con
    `navigator.clipboard.writeText`;
  - un `aria-live` dice "Copiado";
  - si falla, selecciona el texto y dice "Selecciona y copia con Ctrl+C";
  - sin estilos en línea (CSP).
- Sin JavaScript, el texto sigue visible y seleccionable.

## R9. Almacenamiento

- **Decision**: migración 009 con dos tablas por persona, `studio_profiles` y `studio_profile_reviews`
  ([data-model.md](data-model.md)). Los textos se cifran con el `Cipher` existente; solo los números y las fechas van en
  claro.
- **Desactualización**: se marca guardando una huella (SHA-256) del perfil al calificar; si el perfil actual tiene otra
  huella, la reseña está desactualizada. No hace falta escribir una bandera.
- **Rationale**: es simple y no tiene estados que se desincronicen.

## R10. Doble clic y concurrencia

- **Decision**: cada persona puede tener un solo pedido de IA del perfil en curso, con un `Set` nuevo en memoria (no hay uno previo en el
  portal que reutilizar) que se libera al terminar; un segundo pedido recibe "ya se está calificando". El botón queda
  `disabled` al enviar con el módulo `disable-on-submit`.
