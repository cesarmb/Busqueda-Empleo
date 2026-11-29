# Feature Specification: Estudio de LinkedIn (primera entrega)

**Feature Branch**: `002-linkedin-studio`

**Created**: 2026-11-29

**Status**: Draft

**Input**: User description: "Nueva sección 'LinkedIn' del portal de búsqueda de empleo, primera entrega. Un estudio en
una sola pantalla organizado en un flujo semanal de 5 fases (Estrategia, Creación, Calidad, Comunidad, Métricas), con un
tablero semanal tipo Kanban abajo. Esta entrega construye las fases 1, 2 y 3: entrevista y Story Bank, perfil de voz y
plan semanal; escribir posts con 21 fórmulas de gancho y vista previa; y un humanizador bilingüe que califica el texto
de 0 a 100 con 5 indicadores calculados sin IA. Modo copiar y pegar: no se publica nada automáticamente."

## Clarifications

### Session 2026-11-29

- Q: ¿El estudio pide su propio consentimiento para enviar voz, historias e ideas a la IA, o amplía el del ranking? → A: Consentimiento aparte para el estudio, por proveedor, con su propia versión y retirable sin afectar al ranking.
- Q: ¿Quién recibe la sección LinkedIn al publicarla? → A: Solo los administradores existentes la reciben asignada; a los usuarios existentes se les asigna a mano; las cuentas nuevas la reciben por defecto con su rol.
- Q: ¿Cuánto tiempo se guardan los datos del estudio? → A: Voz e historias hasta que la persona las borre; planes y borradores se borran solos 90 días después de su semana, salvo los borradores aprobados, que se guardan hasta que la persona los borre.
- Cambio pedido el 2026-11-29: los cinco indicadores se muestran en español porque el portal es para personas de habla hispana (Ritmo, Datos concretos, Frases de relleno, Huella tipográfica y Naturalidad).
- Q: ¿Se puede aprobar un borrador por debajo de 70? → A: Sí, como excepción: la persona escribe el motivo en una línea y la tarjeta queda marcada "aprobado con excepción".

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Revisar un borrador con el humanizador (Priority: P1)

Una persona pega el texto de un post (escrito por ella o por una IA) en el Centro de calidad. Ve al instante una
puntuación humana de 0 a 100, cinco indicadores con su nota y las frases o caracteres que delatan texto generado por
máquina, subrayados y con una sugerencia. Corrige, la nota se recalcula mientras escribe y, cuando llega al umbral, lo
aprueba y lo copia para pegarlo en LinkedIn.

**Why this priority**: Es la parte que da valor desde el primer día, aunque la persona no use nada más: cualquier
borrador, venga de donde venga, sale con menos riesgo de sonar a IA. No gasta saldo de IA y no depende de las otras
fases.

**Independent Test**: Pegar un texto con clichés y rayas largas, comprobar la nota, los cinco indicadores y los
resaltados; limpiar lo mecánico, corregir hasta llegar a 70 o más y copiar el texto aprobado.

**Acceptance Scenarios**:

1. **Given** el Centro de calidad vacío, **When** la persona pega un borrador, **Then** ve en menos de un segundo la
   puntuación total, las notas de Burstiness, Specificity, Slop density, Fingerprint y Voice, y el idioma detectado.
2. **Given** un borrador en español con "en el mundo actual" y una raya larga, **When** se califica, **Then** ambas
   marcas aparecen subrayadas en el texto con su explicación y una sugerencia de cambio.
3. **Given** un borrador en inglés, **When** se califica, **Then** el idioma detectado es inglés y se usa la lista de
   clichés en inglés; **When** la persona cambia el idioma a mano, **Then** la nota se recalcula con la otra lista.
4. **Given** un borrador con caracteres invisibles y rayas largas, **When** la persona elige "Limpiar lo mecánico",
   **Then** desaparecen los caracteres invisibles, las rayas largas se sustituyen por puntuación normal y la nota de
   Fingerprint sube, sin cambiar las palabras.
5. **Given** un borrador con 64 de puntuación, **When** intenta aprobarlo, **Then** no puede aprobarlo directamente y
   ve qué le falta: 70 o más en total y ningún indicador por debajo de 55.
6. **Given** ese mismo borrador, **When** elige "Aprobar con excepción" y escribe el motivo, **Then** queda aprobado y
   marcado "aprobado con excepción" con su nota y su motivo; sin motivo, no se aprueba.
7. **Given** un borrador con 70 o más y ningún indicador debajo de 55, **When** lo aprueba, **Then** queda aprobado y
   puede copiarlo con un clic, sin que el sitio lo publique en ningún lado.
8. **Given** un borrador aprobado, **When** la persona edita su texto, **Then** vuelve a Calidad, pierde la aprobación
   y debe aprobarse otra vez.

---

### User Story 2 - Escribir un post con fórmulas de gancho (Priority: P2)

Una persona escribe una idea (o abre una tarjeta de su plan), elige una de las 21 fórmulas de gancho y pide a su IA un
borrador. Recibe tres ganchos alternativos y un post completo en su voz, con datos de sus propias historias. Ve cómo se
verá en LinkedIn, incluido dónde se corta con "…ver más", elige el gancho que prefiere y lo manda a Calidad.

**Why this priority**: Es la razón principal para usar la sección, pero gasta saldo de IA y rinde más cuando ya existen
la voz y el Story Bank; sin el humanizador no hay forma de revisar lo que produce.

**Independent Test**: Con una IA conectada, escribir una idea, elegir una fórmula, generar, cambiar de gancho, ver la
vista previa y enviar el borrador a Calidad.

**Acceptance Scenarios**:

1. **Given** la persona en Creación, **When** abre el selector de fórmulas, **Then** ve las 21 con su nombre, para qué
   sirve, un ejemplo en español y otro en inglés, y la trampa a evitar.
2. **Given** una idea y una fórmula elegidas, **When** la persona presiona "Generar", **Then** se hace una sola llamada a
   su IA conectada y recibe tres ganchos y un borrador completo en el idioma elegido.
3. **Given** que no presionó "Generar", **When** escribe o cambia de fórmula, **Then** no se llama a la IA ni se gasta
   saldo.
4. **Given** un borrador generado, **When** elige otro de los tres ganchos, **Then** el borrador cambia su apertura sin
   volver a llamar a la IA.
5. **Given** un borrador, **When** ve la vista previa, **Then** se muestra como un post de LinkedIn con la marca de
   "…ver más" en el punto donde LinkedIn lo corta.
6. **Given** un borrador listo, **When** lo guarda, **Then** pasa a la columna Calidad del tablero y se abre en el
   Centro de calidad.
7. **Given** que no tiene IA conectada o no aceptó el consentimiento del estudio, **When** entra a Creación, **Then**
   ve cómo conectarla o aceptarlo y puede seguir escribiendo a mano.
8. **Given** que aceptó el consentimiento del ranking pero no el del estudio, **When** presiona "Generar", **Then** se le
   pide el del estudio y no se envía nada hasta que lo acepte.

---

### User Story 3 - Planear la semana y seguirla en el tablero (Priority: P3)

Una persona arma su semana: para cada día decide si publica o solo interactúa, el tipo de contenido, la fórmula de
gancho, la hora y el idioma, y anota las 10 cuentas con las que va a interactuar. Cada día con post aparece como una
tarjeta en el tablero de abajo, que avanza de Plan a Borrador, Calidad y Aprobado conforme trabaja.

**Why this priority**: Conecta todo y da constancia, pero sin las historias 1 y 2 no hay nada que mover por el tablero.

**Independent Test**: Crear un plan con tres días de post, ver las tres tarjetas en Plan, abrir una, escribir su
borrador y verla avanzar hasta Aprobado; exportar el plan a Markdown e importarlo de nuevo.

**Acceptance Scenarios**:

1. **Given** una semana sin plan, **When** la persona llena los 7 días, **Then** cada día con post crea una tarjeta en
   la columna Plan con su día, hora, tipo de contenido, fórmula e idioma.
2. **Given** la lista de cuentas, **When** anota las 10, **Then** quedan agrupadas en 5 de alcance, 3 colegas y 2
   posibles clientes o reclutadores.
3. **Given** una tarjeta en Plan, **When** la abre, **Then** llega a Creación con la fórmula y el idioma ya elegidos.
4. **Given** un plan, **When** lo exporta, **Then** descarga un archivo Markdown con el formato de `plan.md`; **When**
   importa ese archivo, **Then** el plan queda igual.
5. **Given** una tarjeta, **When** su borrador cambia de estado, **Then** la tarjeta se mueve sola a la columna que le
   corresponde; las columnas Publicado y Medido se pueden marcar a mano en esta entrega.

---

### User Story 4 - Perfil de voz y Story Bank (Priority: P4)

Una persona describe su voz (quién es, a quién le escribe, cómo suena, palabras que usa y que evita) o la importa desde
un `voice.md`. Después su IA la entrevista con preguntas sobre su carrera y guarda las respuestas como historias
reutilizables, que los borradores usan para no inventar datos.

**Why this priority**: Mejora mucho los borradores, pero las historias 1 a 3 funcionan sin ella.

**Independent Test**: Importar un `voice.md`, editar un campo y exportarlo; responder una entrevista de 5 preguntas y
ver las historias guardadas; generar un borrador y comprobar que usa una historia.

**Acceptance Scenarios**:

1. **Given** un archivo `voice.md`, **When** lo importa, **Then** los campos de la voz se llenan con su contenido;
   **When** exporta, **Then** obtiene un Markdown con el mismo formato.
2. **Given** la entrevista, **When** la persona presiona "Siguiente pregunta", **Then** su IA hace una pregunta sobre su
   carrera y, al responder, la respuesta queda guardada como historia con su tema.
3. **Given** historias guardadas, **When** genera un borrador, **Then** el borrador puede usar los datos de una historia
   y nunca inventa números, empresas ni cargos que no estén en ella.
4. **Given** una historia, **When** la edita o la borra, **Then** el cambio aplica a los siguientes borradores.

---

### Edge Cases

- Un borrador vacío o de menos de 3 frases: la nota se muestra como "texto muy corto para calificar" y no se puede
  aprobar.
- Un borrador que mezcla español e inglés: se toma el idioma con más palabras y se avisa que es mixto; la persona puede
  cambiarlo.
- Un texto pegado de más de 3,000 caracteres (el límite de LinkedIn): se avisa cuántos sobran y no se puede aprobar.
- La IA no responde, se queda sin saldo o rechaza la llave: se muestra el mismo tipo de mensaje que en el ranking y el
  borrador o la entrevista en curso no se pierden.
- La IA devuelve algo que no son tres ganchos y un borrador: se avisa y se puede reintentar sin perder la idea.
- Un `voice.md` o `plan.md` con formato distinto al esperado: se importa lo que se reconoce y se dice qué se ignoró.
- Una tarjeta cuyo día ya pasó sin aprobar: queda marcada como atrasada, sin moverse sola, y se borra 90 días después
  del fin de su semana si nunca se aprueba.
- La persona pierde el permiso de la sección mientras trabaja: en su siguiente acción ve el aviso de acceso denegado,
  como en las demás secciones.

## Requirements *(mandatory)*

### Functional Requirements

**Sección y navegación**

- **FR-001**: El sitio MUST tener una sección "LinkedIn" en la barra lateral, con su propio permiso de sección, que el
  administrador asigna en Administrar usuarios igual que las demás; entra en el máximo de secciones de ambos roles.
- **FR-001a**: Al publicar la sección, los administradores existentes MUST recibirla ya asignada y los usuarios
  existentes MUST NOT recibirla hasta que el administrador se la asigne; las cuentas que se den de alta después la
  reciben por defecto, como las demás secciones de su rol.
- **FR-002**: La sección MUST mostrar en una sola pantalla las 5 fases del flujo semanal como pasos numerados
  (Estrategia, Creación, Calidad, Comunidad, Métricas), cada una con un indicador de su estado; Comunidad y Métricas
  MUST mostrarse como "Próximamente" en esta entrega.
- **FR-003**: La sección MUST mostrar un tablero de la semana con las columnas Plan, Borrador, Calidad, Aprobado,
  Publicado y Medido, donde cada post planeado o escrito es una tarjeta.
- **FR-004**: La sección MUST funcionar en escritorio y en celular, con el diseño del resto del sitio.

**Fase 1: Estrategia**

- **FR-005**: La persona MUST poder llenar y editar su perfil de voz: quién es, a quién le escribe, cómo suena,
  palabras que usa, palabras que evita y temas.
- **FR-006**: La persona MUST poder importar y exportar su perfil de voz en Markdown con el formato de `voice.md`.
- **FR-007**: La entrevista MUST hacer una pregunta a la vez sobre la carrera de la persona (roles, números, momentos
  clave, aprendizajes, posturas), solo cuando ella lo pide, y guardar cada respuesta como una historia con su tema.
- **FR-008**: La persona MUST poder ver, editar y borrar sus historias.
- **FR-009**: El plan semanal MUST cubrir 7 días; cada día es "publicar" o "solo interactuar" y, si publica, lleva tipo
  de contenido, fórmula de gancho, hora sugerida e idioma (español o inglés).
- **FR-010**: El plan MUST incluir una lista de 10 cuentas para interactuar: 5 de alcance, 3 colegas y 2 posibles
  clientes o reclutadores, cada una con nombre y enlace opcional.
- **FR-011**: La persona MUST poder importar y exportar el plan en Markdown con el formato de `plan.md`.
- **FR-012**: Cada día del plan con post MUST crear una tarjeta en la columna Plan del tablero.

**Fase 2: Creación**

- **FR-013**: El sitio MUST ofrecer 21 fórmulas de gancho, cada una con nombre, para qué sirve, plantilla, un ejemplo en
  español, un ejemplo en inglés y la trampa a evitar.
- **FR-014**: Al presionar "Generar", el sitio MUST hacer una llamada a la IA que la persona conectó para el ranking y
  recibir tres ganchos alternativos y un borrador completo en el idioma elegido, usando su voz y sus historias.
- **FR-015**: El sitio MUST NOT llamar a la IA sin que la persona lo pida con una acción explícita (generar, siguiente
  pregunta).
- **FR-015a**: Antes de la primera llamada del estudio a un proveedor, la persona MUST aceptar un consentimiento propio
  del estudio para ese proveedor, distinto del consentimiento del ranking, que dice qué se envía (voz, historias, idea y
  borrador), para qué y quién paga; queda registrado con su versión y fecha.
- **FR-015b**: La persona MUST poder retirar el consentimiento del estudio sin afectar el del ranking, y viceversa; sin
  consentimiento vigente del estudio no se envía nada de sus datos a ese proveedor y la escritura a mano sigue
  disponible.
- **FR-016**: Los borradores generados MUST NOT inventar números, empresas, cargos ni resultados que no estén en las
  historias o en la idea de la persona.
- **FR-017**: La persona MUST poder elegir uno de los tres ganchos, editar el borrador a mano y escribir un borrador sin
  IA.
- **FR-018**: El sitio MUST mostrar una vista previa del post como se ve en LinkedIn, marcando el punto donde aparece
  "…ver más" y el conteo de caracteres frente al máximo de LinkedIn.
- **FR-019**: Al guardar un borrador, su tarjeta MUST pasar a la columna Calidad.

**Fase 3: Calidad**

- **FR-020**: El Centro de calidad MUST calificar cualquier texto pegado o guardado con una puntuación humana de 0 a 100
  y cinco indicadores de 0 a 100, con nombre en español: Ritmo (variación del largo de las frases), Datos concretos
  (números, nombres, fechas), Frases de relleno (frases cliché de texto generado), Huella tipográfica (rayas largas,
  caracteres invisibles y otras marcas tipográficas) y Naturalidad (primera persona y tono de conversación).
- **FR-021**: La calificación MUST hacerse sin llamar a una IA, sin costo y al instante mientras la persona escribe.
- **FR-022**: El sitio MUST detectar si el texto está en español o en inglés, usar la lista de clichés de ese idioma y
  permitir cambiar el idioma a mano.
- **FR-023**: El sitio MUST resaltar en el texto cada frase cliché, raya larga y carácter invisible detectado, con su
  motivo y una sugerencia.
- **FR-024**: El botón "Limpiar lo mecánico" MUST quitar caracteres invisibles y sustituir rayas largas y comillas o
  signos tipográficos raros, sin cambiar las palabras del texto.
- **FR-025**: Un borrador MUST aprobarse directamente solo con 70 o más de puntuación total y ningún indicador por
  debajo de 55; si no cumple, el sitio MUST decir qué le falta.
- **FR-025a**: Un borrador que no cumple MUST poder aprobarse como excepción solo si la persona escribe el motivo (de 5
  a 200 caracteres); queda marcado "aprobado con excepción" con su nota y su motivo, visible en la tarjeta.
- **FR-026**: Un borrador aprobado MUST quedar en la columna Aprobado y poder copiarse con un clic; el sitio MUST NOT
  publicarlo ni enviarlo a ningún servicio en esta entrega.

**Datos, privacidad y terceros**

- **FR-027**: El perfil de voz, las historias, el plan y los borradores son datos personales: MUST guardarse cifrados,
  verse solo por su dueño y borrarse cuando se elimina definitivamente a la persona.
- **FR-027a**: El perfil de voz y las historias MUST conservarse hasta que la persona los borre. Los planes y los
  borradores no aprobados MUST borrarse solos 90 días después del fin de su semana; los borradores aprobados MUST
  conservarse hasta que la persona los borre. La purga corre con la purga diaria del sitio.
- **FR-028**: Ni la sección ni sus registros MUST mostrar a otras personas o al administrador el contenido de los
  borradores, las historias o la voz.
- **FR-029**: Las fórmulas, reglas y listas tomadas de `linkedin-marketing` (licencia MIT) MUST llevar su atribución;
  el material del paquete `li-*`, que no tiene licencia, MUST NOT copiarse: el detector, las fórmulas y las listas se
  escriben con criterios propios.

### Key Entities

- **Perfil de voz**: cómo escribe la persona (quién es, a quién le escribe, tono, palabras que usa y evita, temas).
  Uno por persona.
- **Historia (Story Bank)**: un dato reutilizable de la carrera de la persona: tema, pregunta que la originó, respuesta
  y fecha. Muchas por persona.
- **Plan semanal**: la semana (de lunes a domingo, hora de México) con sus 7 días y la lista de 10 cuentas. Uno por
  semana y persona.
- **Día del plan**: publicar o solo interactuar; si publica, tipo de contenido, fórmula, hora e idioma.
- **Cuenta objetivo**: nombre, enlace opcional y grupo (alcance, colega, cliente o reclutador).
- **Borrador (tarjeta)**: el texto de un post con su idea, fórmula, gancho elegido, idioma, última calificación,
  estado (Plan, Borrador, Calidad, Aprobado, Publicado, Medido) y, si se aprobó con excepción, su motivo; puede venir de
  un día del plan o no.
- **Fórmula de gancho**: una de las 21, con nombre, propósito, plantilla, ejemplos en español e inglés y trampa.
- **Calificación**: la puntuación total y las cinco notas de un texto, con las marcas detectadas y el idioma usado.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Al pegar o editar un borrador de hasta 3,000 caracteres, la persona ve su calificación actualizada en
  menos de 1 segundo.
- **SC-002**: En un conjunto de prueba de 20 textos (10 en español y 10 en inglés, mitad escritos por personas y mitad
  generados por IA sin editar), al menos 8 de cada 10 textos generados quedan por debajo de 70 y al menos 8 de cada 10
  escritos por personas quedan en 70 o más.
- **SC-003**: La persona puede ir de una idea a un borrador aprobado y copiado en menos de 10 minutos.
- **SC-004**: Ninguna acción del estudio llama a la IA ni publica algo sin una acción explícita de la persona, y ninguna
  publica nada en esta entrega: se comprueba con pruebas para cada acción.
- **SC-005**: Exportar e importar el perfil de voz y el plan conserva el 100 % de los campos reconocidos.
- **SC-006**: La pantalla se usa completa en un celular de 375 px de ancho sin desplazarse hacia los lados, salvo dentro
  del tablero.

## Assumptions

- La IA es la misma que la persona eligió para el ranking en Conectar (Claude, ChatGPT o Gemini), con su llave y su
  saldo; el estudio tiene su propio consentimiento por proveedor (FR-015a).
- La semana va de lunes a domingo en hora de México; el tablero muestra la semana actual y se puede ir a la anterior o
  a la siguiente.
- El punto de "…ver más" se toma como el que usa LinkedIn en el feed para un post de texto (unos 210 caracteres o 3
  líneas, lo que llegue primero), y el máximo de un post es 3,000 caracteres.
- La lista de clichés en español se arma con criterio propio para este proyecto; la de inglés también, inspirada en
  patrones públicos conocidos, sin copiar el `slop.json` del paquete `li-*`.
- Fuera de alcance en esta entrega: Comunidad (responder y comentar), Métricas, carruseles, reutilizar contenido largo,
  publicar con Publora y leer LinkedIn con Apify.
