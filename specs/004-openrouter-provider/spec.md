# Feature Specification: OpenRouter como cuarto proveedor de IA

**Feature Branch**: `004-openrouter-provider`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "Agregar OpenRouter como cuarto proveedor de IA del portal (junto a Claude, ChatGPT y
Gemini), para el ranking de vacantes contra el CV y para todas las tareas del estudio de LinkedIn. Cada persona
escribe en Conectar, junto a su llave, el modelo que quiere usar; el sitio lo valida y se puede cambiar sin volver a
pegar la llave. Privacidad estricta obligatoria: solo servidores que no retienen datos ni entrenan con ellos y que
respetan la salida JSON estricta. No se aceptan modelos gratuitos. El CV en PDF se envía sin lectores de PDF de pago.
Consentimientos nuevos que expliquen que OpenRouter reenvía a otro proveedor. Errores mapeados a los mensajes
existentes, incluidos los que llegan dentro de una respuesta correcta. Guía paso a paso en Conectar. Los mensajes que
nombran a los proveedores se generan desde la lista. Interfaz en español, mismo diseño, escritorio y celular. TDD."

## Contexto

Hoy el portal trabaja con tres proveedores de IA: Claude, ChatGPT y Gemini. Cada persona conecta su propia llave en
Conectar y el modelo de cada proveedor lo fija el administrador. OpenRouter es un servicio que, con una sola llave y un
solo saldo, da acceso a modelos de muchos proveedores. Esta funcionalidad lo suma como cuarta opción. A diferencia de
los otros tres, aquí **cada persona elige su modelo**, y el portal **obliga** a que sus datos solo viajen a servidores
que no los guardan ni entrenan con ellos.

## Clarifications

### Session 2026-11-30

- Q: Si el modelo elegido no lee PDF, ¿qué se hace con el CV? → A: Solo se aceptan modelos que leen el PDF por sí
  mismos en un servidor que cumple la privacidad estricta. El CV nunca pasa por un lector intermedio, ni gratuito ni de
  pago.
- Q: ¿Los modelos gratuitos (`:free`) se bloquean para todo o solo para el CV? → A: Para todo: ranking y estudio.
- Q: ¿Un modelo para todo o uno para el ranking y otro para el estudio? → A: Uno solo para todo, en un solo campo de
  Conectar; por eso debe cumplir también la lectura de PDF aunque se use en el estudio.
- Q (análisis): si el portal no puede confirmar qué servidores no guardan datos, ¿se envía con una regla más suave?
  → A: No. Sin esa confirmación no se conecta ni se envía nada.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar OpenRouter con un modelo elegido (Priority: P1)

Una persona abre Conectar y ve la tarjeta "OpenRouter" junto a las de Claude, ChatGPT y Gemini. Sigue la guía (crear
la cuenta, cargar saldo, crear la llave, revisar la privacidad), pega su llave y escribe el identificador del modelo
que quiere, por ejemplo `proveedor/modelo`. El portal comprueba, sin gastar saldo, que la llave sirve y que el modelo
existe, no es gratuito y tiene al menos un servidor que cumple la privacidad estricta, la salida estricta y la lectura propia del PDF. Si todo
está bien, la tarjeta queda "Conectado" y muestra el modelo. Si algo falla, el mensaje dice qué falló y cómo
arreglarlo.

**Why this priority**: sin conexión no hay nada más; además es donde se aplica la regla de privacidad.

**Independent Test**: conectar una llave válida con un modelo que cumple y ver la tarjeta "Conectado" con el modelo;
intentarlo con un modelo gratuito, inexistente o sin servidores privados y ver el mensaje correspondiente sin que se
guarde nada.

**Acceptance Scenarios**:

1. **Given** una llave válida y un modelo que cumple, **When** la persona guarda, **Then** la llave queda guardada
   cifrada, el modelo queda guardado y la tarjeta muestra "Conectado" con el nombre del modelo.
2. **Given** una llave rechazada por OpenRouter, **When** la persona guarda, **Then** ve "OpenRouter rechazó tu llave"
   y no se guarda nada.
3. **Given** un modelo gratuito (su identificador termina en `:free`), **When** la persona guarda, **Then** ve que los
   modelos gratuitos no se aceptan porque pueden guardar lo que envías, y no se guarda nada.
4. **Given** un modelo que no existe en OpenRouter, **When** la persona guarda, **Then** ve "Ese modelo no existe en
   OpenRouter; revisa cómo lo escribiste" y no se guarda nada.
5. **Given** un modelo que existe pero no tiene ningún servidor que cumpla la privacidad estricta, la salida estricta
   y la lectura propia de PDF,
   **When** la persona guarda, **Then** ve que ese modelo no se puede usar con la privacidad del portal y una
   sugerencia de elegir otro, y no se guarda nada.
6. **Given** una conexión vigente, **When** la persona cambia solo el modelo, **Then** no tiene que volver a pegar la
   llave y el modelo nuevo se valida igual que al conectar.
7. **Given** una conexión vigente, **When** la persona la retira, **Then** la llave y el modelo se borran como en los
   demás proveedores.

---

### User Story 2 - Rankear vacantes contra el CV con OpenRouter (Priority: P1)

Una persona con OpenRouter conectado, y con el consentimiento de envío del CV a OpenRouter aceptado, lanza una búsqueda
con ranking y elige OpenRouter. El ranking se calcula con su modelo, enviando el CV en PDF para que lo lea el propio
modelo, sin lectores intermedios. Si algo falla, la búsqueda queda sin ranking con el mismo tipo de mensaje que con los otros proveedores.

**Why this priority**: es el uso principal de la IA en el portal.

**Independent Test**: con OpenRouter conectado y el consentimiento aceptado, lanzar una búsqueda con ranking y ver los
puntajes; quitar el consentimiento y ver que no se envía nada.

**Acceptance Scenarios**:

1. **Given** OpenRouter conectado y el consentimiento aceptado, **When** se lanza una búsqueda con ranking, **Then**
   cada vacante recibe su puntaje igual que con los otros proveedores.
2. **Given** OpenRouter conectado sin el consentimiento de envío del CV, **When** la persona elige OpenRouter para
   rankear, **Then** se le pide aceptarlo y no se envía nada.
3. **Given** cualquier envío del CV, **When** se arma la petición, **Then** pide la privacidad estricta y pide
   explícitamente que el propio modelo lea el PDF, sin lectores intermedios.
4. **Given** una respuesta de error de OpenRouter (o un error dentro de una respuesta que parece correcta), **When**
   termina la llamada, **Then** la búsqueda muestra el mensaje que corresponde: llave inválida, sin saldo, rechazado,
   no disponible, modelo no disponible o salida inválida.
5. **Given** que el modelo ya no tiene servidores que cumplan la privacidad, **When** se intenta rankear, **Then** el
   mensaje lo dice y sugiere cambiar el modelo en Conectar.

---

### User Story 3 - Usar OpenRouter en el estudio de LinkedIn (Priority: P2)

Una persona con OpenRouter conectado y el consentimiento del estudio aceptado usa todas las tareas de IA del estudio:
redactar un post, la entrevista, proponer comentarios, proponer respuestas y clasificar a quienes interactuaron. Cada
una funciona igual que con los otros proveedores, con su confirmación de gasto (💲).

**Why this priority**: amplía el estudio, pero el estudio ya funciona con los otros tres proveedores.

**Independent Test**: con OpenRouter como única IA conectada, generar un borrador de post y una propuesta de
comentario, y confirmar que sin `confirm=yes` no hay llamada.

**Acceptance Scenarios**:

1. **Given** OpenRouter como IA del estudio y el consentimiento del estudio aceptado, **When** la persona pide un
   borrador, una pregunta de entrevista, comentarios, una respuesta o una clasificación, **Then** recibe el resultado
   con la misma forma y las mismas validaciones que con los otros proveedores.
2. **Given** cualquier ruta del estudio que gasta saldo, **When** llega sin la confirmación, **Then** no se llama a
   OpenRouter (constitución 1.1.0).
3. **Given** un texto ajeno (un post o un comentario de otra persona), **When** se envía a OpenRouter, **Then** viaja
   delimitado igual que con los otros proveedores y con la misma privacidad estricta.

---

### User Story 4 - Mensajes que nombran a los proveedores (Priority: P3)

Los avisos que hoy dicen "Conecta tu llave de Claude, ChatGPT o Gemini" incluyen OpenRouter y se arman a partir de la
lista de proveedores, de modo que un proveedor futuro no obliga a buscar textos sueltos.

**Why this priority**: es coherencia del sitio; no bloquea el uso.

**Independent Test**: revisar las pantallas sin IA conectada y ver que todos los avisos nombran a los cuatro
proveedores.

**Acceptance Scenarios**:

1. **Given** una persona sin ninguna IA conectada, **When** abre la búsqueda o cualquier fase del estudio que usa IA,
   **Then** el aviso nombra a Claude, ChatGPT, Gemini y OpenRouter.
2. **Given** la lista de proveedores, **When** se agrega uno, **Then** todos los avisos lo incluyen sin editar cada
   texto.

---

### Edge Cases

- El modelo guardado deja de existir o pierde sus servidores privados después de conectarlo: el uso falla con el
  mensaje de "modelo no disponible" y sugiere cambiarlo en Conectar; la conexión no se borra.
- La llave sigue siendo válida pero se acabó el saldo, o se alcanzó un tope de gasto de la cuenta de OpenRouter: el
  mensaje es "sin saldo o cuota" y no se reintenta.
- OpenRouter pide esperar (límite de peticiones) o el servidor del modelo está caído: se trata como "no disponible" y
  se reintenta con las mismas esperas que hoy.
- El modelo elegido no lee PDF, o solo lo lee en servidores que no cumplen la privacidad: no se puede conectar
  (FR-003). Si deja de leerlo después, el ranking falla como "modelo no disponible" y sugiere cambiarlo.
- La respuesta llega como correcta pero trae un error dentro, o llega cortada: se trata como error, nunca como
  ranking o borrador válido.
- El moderador del servidor bloquea el contenido: se trata como "rechazado".
- La persona escribe el modelo con espacios o mayúsculas de más: se quitan los espacios de los extremos y se pasa a
  minúsculas, como lo usa OpenRouter, antes de validarlo.
- OpenRouter no deja confirmar qué servidores no guardan datos (por permisos de la llave o porque no responde): no se
  conecta y no se envía nada. El mensaje lo explica (FR-006).
- La persona tiene varias IA conectadas: elige OpenRouter igual que elige hoy entre las otras tres.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Conectar MUST mostrar la tarjeta "OpenRouter" con la misma apariencia que las de los otros proveedores,
  con campo de llave y campo de modelo, ambos con etiqueta.
- **FR-002**: Al conectar, el portal MUST validar la llave con una lectura sin costo y MUST guardarla cifrada igual
  que las demás llaves; la llave nunca se muestra completa ni aparece en el registro.
- **FR-003**: Al conectar o cambiar el modelo, el portal MUST comprobar, sin gastar saldo, que el modelo existe, que no
  es gratuito y que tiene al menos un servidor que cumple a la vez la privacidad estricta (FR-006) y la salida
  estricta (FR-007), y que el propio modelo lee PDF en ese servidor (FR-008). Si no cumple, MUST mostrar cuál de las condiciones falló y no guardar nada.
- **FR-004**: La persona MUST poder cambiar el modelo sin volver a pegar la llave, y retirar la conexión como en los
  demás proveedores.
- **FR-005**: El portal MUST rechazar los modelos gratuitos (identificador terminado en `:free`) para todos los usos.
- **FR-006**: Toda petición a OpenRouter MUST exigir que solo la atiendan servidores que no retienen los datos y no
  entrenan con ellos, ni siquiera por unos días para revisar abusos. Si OpenRouter no encuentra un servidor así, o si
  el portal no puede confirmar cuáles lo son, la petición no se envía; nunca se relaja la regla.
- **FR-007**: Toda petición MUST exigir que solo la atiendan servidores que respetan la salida JSON estricta, y la
  respuesta MUST pasar las mismas validaciones que con los otros proveedores.
- **FR-008**: El CV MUST enviarse para que lo lea el propio modelo en el servidor que cumple la privacidad; la
  petición MUST prohibir cualquier lector intermedio de PDF, gratuito o de pago. Así el CV no llega a terceros fuera
  de la regla de privacidad y no hay costos de lectura sin aprobación (constitución 1.1.0).
- **FR-009**: El ranking con OpenRouter MUST usar las mismas instrucciones, el mismo esquema y los mismos lotes que con
  los otros proveedores.
- **FR-010**: Las cinco tareas de IA del estudio (borrador de post, pregunta de entrevista, comentarios, respuesta y
  clasificación) MUST funcionar con OpenRouter con las mismas reglas, delimitación de texto ajeno y confirmación de
  gasto.
- **FR-011**: Debe haber dos consentimientos nuevos para OpenRouter, uno para el CV y otro para el estudio, que
  expliquen que OpenRouter reenvía la petición a otro proveedor según el modelo elegido y que el portal exige que ese
  proveedor no guarde ni entrene con los datos. Sin el consentimiento vigente, no se envía nada.
- **FR-012**: Los errores de OpenRouter MUST mapearse a los errores que ya existen:
  - llave rechazada → "llave inválida";
  - sin saldo o tope de gasto → "sin saldo";
  - contenido bloqueado o negativa del modelo → "rechazado";
  - modelo inexistente o sin servidores que cumplan → "modelo no disponible";
  - límite de peticiones, tiempo agotado o servidor caído → "no disponible", con los reintentos actuales;
  - respuesta incompleta o que no cumple el esquema → "salida inválida".
- **FR-013**: Una respuesta con estado correcto que traiga un error adentro, o que termine por error o cortada, MUST
  tratarse como error según FR-012.
- **FR-014**: Para OpenRouter, el mensaje de "modelo no disponible" MUST indicar que la persona lo cambia en Conectar,
  no el administrador.
- **FR-015**: Conectar MUST ofrecer una guía paso a paso para OpenRouter: crear la cuenta, cargar saldo, crear la llave,
  revisar la privacidad de la cuenta, cómo copiar el identificador del modelo y los problemas comunes.
- **FR-016**: Los avisos que nombran a los proveedores de IA MUST armarse desde la lista de proveedores e incluir a
  OpenRouter.
- **FR-017**: Toda la interfaz nueva MUST estar en español, con el diseño actual, y cumplir la revisión de
  accesibilidad en escritorio y celular.
- **FR-018**: Los datos existentes (conexiones, consentimientos y búsquedas de los otros tres proveedores) MUST
  conservarse intactos al agregar OpenRouter.
- **FR-019**: El registro técnico de errores MUST guardar el estado y el tipo de error de OpenRouter sin la llave ni el
  contenido enviado.

### Key Entities

- **Conexión de OpenRouter**: la de cada persona; guarda la llave cifrada, el modelo elegido, la fecha y el estado
  (vigente o vencida). Es una conexión más de Conectar.
- **Consentimiento de OpenRouter**: uno para el CV y otro para el estudio, con su versión de texto, como en los demás
  proveedores.
- **Búsqueda con ranking**: puede tener OpenRouter como proveedor del ranking.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una persona con cuenta de OpenRouter con saldo conecta su llave y su modelo en menos de 5 minutos
  siguiendo la guía.
- **SC-002**: El 100 % de las peticiones a OpenRouter, en todas las rutas, exige la privacidad estricta y la salida
  estricta, y el 100 % de los envíos del CV prohíbe los lectores intermedios de PDF; una prueba revisa cada tipo de petición.
- **SC-003**: El 100 % de los intentos de conectar con un modelo gratuito, inexistente o sin servidores privados
  termina con un mensaje que dice la causa y sin guardar nada.
- **SC-004**: Ninguna ruta que gasta saldo llama a OpenRouter sin la confirmación explícita; la prueba de rutas con
  costo lo cubre.
- **SC-005**: Un ranking de 50 vacantes con un modelo que cumple termina con la misma tasa de éxito que con los otros
  proveedores (todas las vacantes con puntaje en una prueba con respuestas de ejemplo).
- **SC-006**: Cada respuesta de error documentada por OpenRouter, incluidos los errores dentro de una respuesta
  correcta, produce el mensaje esperado.
- **SC-007**: Después de la actualización, el 100 % de las conexiones, consentimientos y búsquedas que ya existían
  siguen igual.

## Assumptions

- OpenRouter ofrece lecturas sin costo para validar la llave y para consultar los servidores de un modelo y sus
  características (privacidad, salida estricta, lectura de archivos). Si alguna no existiera, el plan lo resuelve con
  la alternativa más cercana sin gastar saldo.
- El portal no muestra precios por modelo; el costo lo ve la persona en su cuenta de OpenRouter, como con los otros
  proveedores. La guía lo advierte.
- No se agregan dependencias nuevas; OpenRouter se usa por su API web como los demás proveedores.
- La privacidad de la cuenta de OpenRouter de la persona puede ser más estricta que la del portal, nunca menos: el
  portal pide su regla en cada petición.
- Fuera de alcance: un modelo distinto por tarea, elegir el modelo de una lista desplegable, mostrar el saldo restante, usar OpenRouter con llaves
  propias de otros proveedores ("BYOK") y la búsqueda web de OpenRouter.
