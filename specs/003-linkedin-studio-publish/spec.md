# Feature Specification: Estudio de LinkedIn (segunda entrega: publicar, comunidad y métricas)

**Feature Branch**: `003-linkedin-studio-publish`

**Created**: 2026-11-29

**Status**: Draft

**Input**: User description: "Segunda entrega del estudio de LinkedIn, sobre la 002 ya desplegada. Agrega cuatro partes:
(1) publicar con Publora, siempre programado con fecha y con confirmación por post; (2) la fase 4 Comunidad: comentar
posts de las 10 cuentas del plan y responder los comentarios de los posts propios, con borradores de la IA aprobados uno
por uno; (3) la fase 5 Métricas: reacciones, comentarios, compartidos e impresiones por post y por semana, comparadas
contra la fórmula y el pilar; (4) quién interactuó: traer con Apify quién reaccionó o comentó y clasificarlo. Todo gasto
y toda acción visible para terceros requiere aprobación explícita y una prueba de que sin ella no ocurre."

## Clarifications

### Session 2026-11-29

- Q: ¿Cómo se pide el consentimiento para que la IA redacte comentarios y respuestas y clasifique a quienes
  interactuaron? → A: Nueva versión del consentimiento del estudio de la 002 que incluye esos usos; quien ya lo aceptó
  lo vuelve a aceptar una vez. Un solo consentimiento para todo el estudio.
- Q: ¿Cuánto tiempo se guardan los datos de otras personas que trae el estudio? → A: 30 días desde que se traen;
  lo que la persona agrega a sus cuentas del plan pasa a ser dato del plan y sigue su retención.
- Q: ¿Quién puede publicar, comentar y responder en LinkedIn desde el portal? → A: Un permiso aparte, "Publicar en
  LinkedIn", en Administrar usuarios; sin él, la persona sigue en modo copiar y pegar.
- Q: Sin el permiso de publicar (o sin el servicio conectado), ¿sirve la fase Comunidad? → A: Sí, en modo copiar y
  pegar: la IA redacta y el humanizador califica igual; al aprobar se copia el texto y se abre el post en LinkedIn, y
  la persona lo marca como hecho para que cuente en el indicador.
- Q: ¿Cuál es la meta semanal de interacciones? → A: 15 por omisión (comentarios en posts ajenos más respuestas a
  comentarios propios), editable por cada persona entre 1 y 100.
- Cambio pedido el 2026-11-30: los comentarios y respuestas son cortos, así que no se les pide el mínimo de 3 frases de
  un post. Su nota pondera Frases de relleno (50 %), Huella tipográfica (25 %) y Naturalidad (25 %), con umbral de 70;
  solo Frases de relleno y Huella tipográfica deben llegar a 55. Ritmo y Datos concretos se muestran pero no cuentan.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Programar un post aprobado (Priority: P1)

Una persona tiene un borrador aprobado en el tablero. Elige "Programar", ve la fecha y hora que propone su plan semanal
(hora de México), puede cambiarla, revisa el texto exacto que saldrá y confirma. El post queda programado en su cuenta
de LinkedIn a través de su servicio de publicación. Hasta la hora de salida puede cancelarlo o moverlo. Cuando sale, la
tarjeta pasa a Publicado con el enlace al post.

**Why this priority**: Cierra el ciclo que la primera entrega dejó en copiar y pegar: lo aprobado sale solo, a la hora
planeada, sin que la persona tenga que estar ahí. Es la base de Comunidad y Métricas, que trabajan sobre posts
publicados.

**Independent Test**: Con la llave del servicio de publicación conectada, programar un borrador aprobado para mañana,
comprobar que aparece programado con su fecha, reprogramarlo, cancelarlo y volver a programarlo; simular la salida y
ver la tarjeta en Publicado con su enlace.

**Acceptance Scenarios**:

1. **Given** un borrador aprobado de una tarjeta del martes a las 08:15, **When** la persona elige "Programar",
   **Then** ve propuesta esa fecha y hora (hora de México), el texto completo que saldrá y la cuenta de LinkedIn de
   destino, y nada se programa hasta que confirma.
2. **Given** la pantalla de confirmación, **When** la persona confirma, **Then** el post queda programado, la tarjeta
   muestra "Programado para mar 08:15" y se registra quién lo confirmó y cuándo.
3. **Given** un post programado, **When** la persona lo reprograma o lo cancela antes de la hora, **Then** el cambio
   aplica en el servicio de publicación y la tarjeta lo refleja; uno cancelado vuelve a Aprobado.
4. **Given** una fecha que ya pasó o a menos de 10 minutos, **When** intenta programar, **Then** no se permite y se le
   pide una hora futura: nunca se publica al momento.
5. **Given** un post programado, **When** el servicio informa que ya salió, **Then** la tarjeta pasa a Publicado con
   el enlace al post en LinkedIn y la fecha real de publicación.
6. **Given** un borrador que no está aprobado, o uno aprobado cuyo texto se editó después, **When** intenta programar,
   **Then** no puede: primero debe aprobarlo (otra vez).
7. **Given** que el servicio rechaza la programación (llave inválida, cuenta desconectada, límite del plan), **When**
   ocurre, **Then** la persona ve qué pasó y qué hacer, y el borrador sigue aprobado y sin programar.

---

### User Story 2 - Comunidad: comentar y responder con aprobación (Priority: P2)

En la fase Comunidad, la persona ve las 10 cuentas de su plan semanal. Pega el enlace de un post de una de esas cuentas
(o pide traer sus posts recientes), y su IA le propone de 1 a 3 comentarios en su voz, ya revisados por el humanizador.
Elige uno, lo ajusta y lo aprueba: solo entonces se publica. También ve los comentarios que recibieron sus propios
posts, pide a su IA una respuesta para los que valen la pena y aprueba cada respuesta antes de que salga. Un indicador
le dice cuántas interacciones lleva en la semana contra su meta.

**Why this priority**: Interactuar es lo que hace que un post propio llegue a más gente, pero es lo más fácil de
abandonar. Juntarlo con el plan semanal y con borradores listos lo vuelve una tarea de minutos.

**Independent Test**: Con un post publicado y una cuenta del plan, pegar el enlace de un post de esa cuenta, generar
comentarios, aprobar uno y comprobar que se publicó; traer los comentarios de un post propio, responder uno y ver que
el indicador de la semana sube en dos.

**Acceptance Scenarios**:

1. **Given** el plan de la semana con 10 cuentas, **When** la persona abre Comunidad, **Then** ve cada cuenta con su
   grupo (alcance, colega, posible cliente o reclutador) y cuántas interacciones lleva con ella esta semana.
2. **Given** el enlace de un post de LinkedIn, **When** pide comentarios, **Then** su IA propone de 1 a 3 comentarios
   en el idioma del post y en su voz, cada uno con su nota del humanizador; esto gasta saldo solo tras esa acción.
3. **Given** los comentarios propuestos, **When** la persona elige uno, lo edita y lo aprueba, **Then** se publica ese
   comentario y solo ese; sin aprobación no se publica ninguno.
4. **Given** un comentario propuesto con nota del humanizador menor a 70, **When** intenta aprobarlo, **Then** ve la
   nota y lo que falta, y puede corregirlo o aprobarlo con excepción explicada, como en Calidad.
5. **Given** un post propio publicado, **When** pide traer sus comentarios, **Then** ve la lista con autor, texto y
   fecha, y cuáles ya respondió.
6. **Given** un comentario recibido, **When** pide una respuesta, la revisa y la aprueba, **Then** la respuesta se
   publica en el hilo correcto de ese comentario.
7. **Given** comentarios y respuestas publicados en la semana, **When** mira la barra de fases, **Then** Comunidad
   muestra "N de M interacciones" contra la meta semanal.

---

### User Story 3 - Métricas por post y por semana (Priority: P3)

En la fase Métricas, la persona ve, para cada post publicado, sus reacciones, comentarios, compartidos e impresiones, y
el total de la semana. Puede comparar cómo rinden sus fórmulas de gancho y sus tipos de contenido para decidir qué
repetir. Al traer las métricas de un post, su tarjeta pasa a Medido.

**Why this priority**: Sin medir, el plan de la semana siguiente se hace a ciegas. Depende de tener posts publicados,
así que va después de publicar.

**Independent Test**: Con dos posts publicados de fórmulas distintas, traer sus métricas, ver los números por post, el
total de la semana y la comparación por fórmula y por tipo de contenido, y comprobar que ambas tarjetas quedaron en
Medido.

**Acceptance Scenarios**:

1. **Given** un post publicado, **When** la persona pide sus métricas, **Then** ve reacciones, comentarios,
   compartidos e impresiones con la fecha en que se tomaron, y la tarjeta pasa a Medido.
2. **Given** métricas ya traídas, **When** las vuelve a pedir días después, **Then** se actualizan y se conserva la
   fecha de cada lectura.
3. **Given** varios posts medidos, **When** abre la comparación, **Then** ve el promedio por fórmula de gancho y por
   tipo de contenido, con cuántos posts respalda cada promedio.
4. **Given** que la lectura gratuita no está disponible y la única opción tiene costo, **When** pide métricas, **Then**
   se le dice el costo aproximado antes y solo se hace si confirma.

---

### User Story 4 - Quién interactuó y a quién seguir (Priority: P4)

Para un post propio, la persona pide traer quién reaccionó y quién comentó. Ve la lista con nombre, cargo y empresa, y
cada persona clasificada como colega, reclutador, posible cliente u otro, según reglas propias del sitio basadas en su
cargo. Puede corregir la clasificación o pedir a su IA que clasifique las dudosas. De ahí sale una lista corta de
seguimiento sugerido: a quién conectar, a quién escribir y a quién agregar a sus cuentas del plan.

**Why this priority**: Convierte la atención que recibe un post en contactos concretos para la búsqueda de empleo.
Gasta saldo del servicio de lectura y depende de tener posts publicados, por eso va al final.

**Independent Test**: Para un post propio con reacciones, traer quién interactuó (con confirmación del costo), ver la
clasificación, corregir una persona, clasificar las dudosas con la IA y mover a alguien a las cuentas del plan.

**Acceptance Scenarios**:

1. **Given** un post propio publicado, **When** pide traer quién interactuó, **Then** ve antes el costo aproximado y
   solo se consulta si confirma.
2. **Given** la lista traída, **When** la ve, **Then** cada persona tiene nombre, cargo, empresa, si reaccionó o
   comentó, y una clasificación con su motivo ("cargo contiene 'Talent Acquisition'").
3. **Given** personas sin clasificación clara, **When** pide a su IA clasificarlas, **Then** se hace solo tras esa
   acción, con el consentimiento del estudio vigente, y se marca que la clasificación vino de la IA.
4. **Given** la lista clasificada, **When** mira el seguimiento sugerido, **Then** ve hasta 10 personas ordenadas por
   relevancia (reclutadores y posibles clientes primero) con una acción sugerida para cada una.
5. **Given** una persona de la lista, **When** elige "Agregar a mis cuentas", **Then** queda en las cuentas del plan de
   la semana siguiente en su grupo, si hay lugar.

---

### Edge Cases

- El servicio de publicación no confirma si el post salió (sin respuesta, caído): la tarjeta queda "Programado" con
  una nota de "sin confirmar" y se vuelve a revisar después; nunca se marca Publicado sin confirmación.
- La persona borra o edita en LinkedIn un post que el sitio publicó: la siguiente lectura de métricas lo detecta y lo
  marca "ya no está en LinkedIn" sin borrar la tarjeta.
- Un post programado cuyo borrador se edita: se cancela la programación, el borrador vuelve a Calidad y hay que aprobar
  y programar otra vez.
- Dos posts programados a la misma hora: se permite, con un aviso de que salen juntos.
- Un enlace pegado en Comunidad que no es de un post de LinkedIn, o de un post que ya no existe: se dice cuál es el
  problema sin gastar saldo de IA.
- Un comentario recibido de alguien que ya respondió la persona en LinkedIn directamente: se marca como respondido al
  traer el hilo.
- La llave del servicio de publicación o de lectura deja de servir: se marca "vencida" en Conectar, como las demás, y
  nada se reintenta solo.
- La persona retira el consentimiento del estudio: los comentarios, respuestas y clasificaciones con IA dejan de estar
  disponibles hasta que lo vuelva a aceptar; publicar posts ya aprobados no usa la IA y sigue disponible.
- El servicio de lectura devuelve cientos de personas: se muestran todas, pero el seguimiento sugerido se limita a 10.

## Requirements *(mandatory)*

### Functional Requirements

**Conexión con el servicio de publicación**

- **FR-001**: La persona MUST poder conectar en Conectar su llave del servicio de publicación, guardada cifrada como
  las demás llaves, comprobada al guardarla y retirable cuando quiera.
- **FR-001a**: Conectar el servicio de publicación, programar posts y publicar comentarios y respuestas MUST requerir el
  permiso "Publicar en LinkedIn", que se asigna en Administrar usuarios aparte de la sección LinkedIn. Al publicar esta
  entrega lo reciben los administradores existentes; a los demás se les asigna a mano. Sin el permiso, esas opciones no
  se muestran, sus rutas responden 403 y la persona sigue copiando y pegando (FR-013a). Métricas y quién interactuó solo leen y
  quedan disponibles con la sección LinkedIn.
- **FR-002**: Tras conectar, la persona MUST elegir cuál de sus cuentas de LinkedIn conectadas en ese servicio usa el
  estudio; el sitio muestra a qué cuenta publicará en cada confirmación.

**Programar y publicar (historia 1)**

- **FR-003**: Solo un borrador aprobado (con o sin excepción) MUST poder programarse; editar su texto después cancela la
  programación y le quita la aprobación.
- **FR-004**: La fecha y hora propuestas MUST salir del día y la hora de su tarjeta en el plan semanal (hora de México);
  un borrador sin día propone el siguiente día hábil a las 09:00. La persona puede cambiarlas.
- **FR-005**: El sitio MUST mostrar antes de confirmar el texto exacto que se publicará, la cuenta de destino y la
  fecha y hora; nada se programa sin esa confirmación explícita, una por post.
- **FR-006**: El sitio MUST NOT publicar al momento: la hora debe ser al menos 10 minutos en el futuro y como máximo
  la que permita el servicio de publicación.
- **FR-007**: La persona MUST poder reprogramar o cancelar un post programado hasta su hora de salida; cancelado, vuelve
  a Aprobado.
- **FR-008**: Cuando el servicio confirme que el post salió, la tarjeta MUST pasar a Publicado con el enlace al post y
  la fecha real; sin confirmación, sigue en Programado.
- **FR-009**: Cada confirmación, reprogramación y cancelación MUST quedar en la auditoría con quién, cuándo y qué post,
  sin el texto del post.

**Comunidad (historia 2)**

- **FR-010**: La fase Comunidad MUST mostrar las cuentas del plan de la semana con su grupo y las interacciones hechas
  con cada una en esa semana.
- **FR-011**: La persona MUST poder pegar el enlace de un post de LinkedIn y pedir de 1 a 3 comentarios propuestos por
  su IA, en el idioma del post, en su voz y con sus historias, cada uno calificado por el humanizador de la 002.
- **FR-012**: Opcionalmente, la persona MUST poder pedir traer los posts recientes de una cuenta del plan para elegir
  uno; esto usa el servicio de lectura y muestra su costo antes de confirmar.
- **FR-013**: Un comentario MUST publicarse solo tras la aprobación explícita de ese comentario. Su nota es la de
  comentarios (sin mínimo de frases; pondera Frases de relleno 50 %, Huella tipográfica 25 % y Naturalidad 25 %);
  publicarlo con nota menor a 70, o con Frases de relleno o Huella tipográfica menor a 55, requiere un motivo.
- **FR-013a**: Sin el permiso de publicar o sin el servicio de publicación conectado, Comunidad MUST funcionar en modo
  copiar y pegar: redactar y calificar igual; al aprobar, copiar el texto y abrir el post en LinkedIn; la persona marca
  la interacción como hecha y cuenta en el indicador (FR-016). Traer los comentarios de los posts propios usa entonces
  el servicio de lectura, con su costo confirmado antes.
- **FR-014**: La persona MUST poder traer los comentarios de sus posts publicados, ver cuáles ya respondió y pedir una
  respuesta propuesta por su IA para cada uno.
- **FR-015**: Una respuesta MUST publicarse solo tras su aprobación explícita, en el hilo del comentario al que
  responde.
- **FR-016**: La barra de fases MUST mostrar en Comunidad "N de M interacciones" de la semana, contando comentarios y
  respuestas publicados o marcados como hechos (FR-013a); la meta M es 15 por omisión y cada persona la cambia entre 1 y
  100.

**Métricas (historia 3)**

- **FR-017**: La persona MUST poder traer, para cada post publicado, reacciones, comentarios, compartidos e
  impresiones, con la fecha de la lectura; al traerlas por primera vez, la tarjeta pasa a Medido.
- **FR-018**: El sitio MUST usar primero la lectura sin costo del servicio de publicación; si no da algún dato y la
  alternativa tiene costo, MUST mostrar el costo aproximado y pedir confirmación antes.
- **FR-019**: La fase Métricas MUST mostrar los números por post, el total de la semana y la comparación por fórmula de
  gancho y por tipo de contenido, con cuántos posts respaldan cada promedio.
- **FR-020**: La barra de fases MUST mostrar en Métricas un resumen de la semana (por ejemplo, "3 medidos · 1,240
  impresiones").

**Quién interactuó (historia 4)**

- **FR-021**: La persona MUST poder traer quién reaccionó y quién comentó un post propio publicado, con nombre, cargo,
  empresa y enlace al perfil, tras ver y confirmar el costo aproximado.
- **FR-022**: El sitio MUST clasificar a cada persona como colega, reclutador, posible cliente u otro con reglas propias
  sobre su cargo y empresa, mostrando el motivo; la persona puede corregir cualquier clasificación.
- **FR-023**: La persona MUST poder pedir a su IA clasificar las personas sin clasificación clara, solo con el
  consentimiento del estudio vigente y tras esa acción; la clasificación queda marcada como hecha por la IA.
- **FR-024**: El sitio MUST sugerir hasta 10 personas para seguimiento, ordenadas por relevancia para la búsqueda de
  empleo, cada una con una acción sugerida (conectar, escribir o agregar a las cuentas del plan).
- **FR-025**: La persona MUST poder agregar a una persona de la lista a las cuentas del plan de la semana siguiente, en
  su grupo, respetando los límites de 5, 3 y 2.

**Aprobación, costo y privacidad (todas las historias)**

- **FR-026**: Toda acción visible para terceros (programar un post, publicar un comentario o una respuesta) y toda
  acción con costo (llamadas a la IA y al servicio de lectura) MUST requerir una acción explícita de la persona para
  ese caso concreto, y MUST tener una prueba que demuestre que sin ella no ocurre.
- **FR-026a**: El consentimiento del estudio MUST tener una nueva versión cuyo texto incluya redactar comentarios y
  respuestas con el texto de posts y comentarios de otras personas, y clasificar a quienes interactuaron. Una persona que
  aceptó la versión anterior MUST aceptar la nueva antes de usar la IA en el estudio (también para escribir posts); la
  anterior deja de valer y retirarla sigue sin afectar al ranking.
- **FR-027**: Los botones que gastan saldo MUST marcarse con 💲 y los que publican algo visible para terceros con un
  aviso de "se publica en LinkedIn".
- **FR-028**: Los datos de terceros (nombres, cargos, empresas, perfiles y textos de comentarios) MUST guardarse
  cifrados y borrarse solos 30 días después de traídos; una persona agregada a las cuentas del plan (FR-025) sigue la
  retención del plan. Los comentarios y respuestas propios también se borran a los 30 días, porque guardan junto el texto
  ajeno al que responden; lo publicado sigue en LinkedIn y el indicador semanal no se afecta. Las métricas propias se
  conservan hasta que la persona las borre.
- **FR-029**: Las llaves, los textos de posts, comentarios y respuestas, y los datos de terceros MUST NOT aparecer en
  los registros.
- **FR-030**: Toda la interfaz nueva MUST estar en español, seguir el diseño actual del sitio y usarse completa en un
  celular de 375 px sin desplazarse hacia los lados, salvo dentro del tablero y de las tablas.
- **FR-031**: Lo reutilizado de skills de terceros MUST respetar su licencia: lo de `linkedin-marketing` (MIT) lleva
  atribución; lo de los paquetes sin licencia se reescribe con criterios propios.

### Key Entities *(include if feature involves data)*

- **Conexión de publicación**: la llave cifrada del servicio de publicación de una persona, su estado (vigente,
  vencida) y la cuenta de LinkedIn elegida.
- **Programación**: el vínculo entre un borrador aprobado y su salida: fecha y hora, estado (programado, publicado,
  cancelado, sin confirmar), identificador en el servicio, enlace y fecha real de publicación.
- **Interacción**: un comentario o una respuesta de la persona: a qué post o comentario responde, la cuenta del plan
  relacionada (si la hay), el texto aprobado, su nota del humanizador, si se aprobó con excepción y su estado.
- **Comentario recibido**: un comentario en un post propio: autor, texto, fecha y si ya se respondió. Dato de tercero.
- **Lectura de métricas**: los números de un post en una fecha: reacciones, comentarios, compartidos e impresiones, y
  de dónde salieron.
- **Persona que interactuó**: alguien que reaccionó o comentó un post propio: nombre, cargo, empresa, perfil, tipo de
  interacción, clasificación, su motivo y si vino de las reglas, de la IA o de la persona. Dato de tercero.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Ningún post, comentario o respuesta se publica, y ninguna llamada con costo se hace, sin una acción
  explícita de la persona para ese caso; hay una prueba por cada acción que lo demuestra.
- **SC-002**: La persona programa un borrador aprobado en menos de 1 minuto desde el tablero.
- **SC-003**: El 100 % de los posts programados que el servicio confirma como publicados aparecen en Publicado con su
  enlace en la siguiente revisión.
- **SC-004**: La persona completa una ronda de 10 interacciones de la semana (comentarios y respuestas) en menos de 20
  minutos.
- **SC-005**: La persona ve las métricas de la semana y la comparación por fórmula en una sola pantalla, sin hojas de
  cálculo aparte.
- **SC-006**: Al menos 8 de cada 10 personas que interactuaron con cargos comunes (reclutamiento, ingeniería, dirección)
  quedan bien clasificadas por las reglas, sin usar la IA, en un conjunto de prueba de 50 cargos.
- **SC-007**: Ningún dato de terceros traído tiene más de 30 días en el sitio.
- **SC-008**: La pantalla se usa completa en un celular de 375 px sin desplazarse hacia los lados, salvo dentro del
  tablero y de las tablas.

## Assumptions

- El servicio de publicación es Publora y el de lectura es Apify, ya usado por el portal para leer vacantes; cada
  persona usa sus propias llaves y su propio saldo. La llave de Apify existente en Conectar se reutiliza.
- Se publica en el perfil personal de LinkedIn de la persona; las páginas de empresa quedan fuera de esta entrega.
- Comentar y responder usan las capacidades del servicio de publicación sobre posts públicos; reaccionar (dar "me
  gusta") a posts de otros queda fuera de esta entrega.
- La confirmación de que un post salió se revisa periódicamente con el servicio de publicación, sin costo; no se
  necesita que el servicio avise al sitio.
- La IA es la de Conectar y su uso exige el consentimiento del estudio de la 002 en su nueva versión (FR-026a).
- El humanizador, el perfil de voz, el Story Bank, el plan semanal y el tablero son los de la 002, sin cambios de
  comportamiento salvo los estados Programado y la columna Medido que ya existía.
- La meta semanal de interacciones por omisión es 15 (las 10 cuentas del plan más respuestas a comentarios propios) y
  la persona puede cambiarla.
- Los costos aproximados del servicio de lectura se calculan con la tarifa publicada del servicio para cada consulta y
  se muestran redondeados hacia arriba.
- Mensajes directos, invitaciones a conectar, carruseles y reutilizar contenido largo quedan fuera de esta entrega.
