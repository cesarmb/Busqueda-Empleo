# Feature Specification: Fase 0, Optimizador de Perfil de LinkedIn

**Feature Branch**: `006-linkedin-profile-optimizer`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "Nueva fase inicial 'Fase 0: Optimizador de Perfil' en el estudio de LinkedIn, antes de
Fase 1 Estrategia y en la misma barra de fases. La persona pega las secciones de su perfil; la foto y el banner se
autoevalúan con casillas. Rúbrica propia de 12 criterios que suman 100 (la de li-profile no tiene licencia y no se
copia; linkedin-profile-optimizer es MIT y puede inspirarla con atribución). Califica la IA de la persona con una acción
explícita. Marcador principal sobre 100 y 12 tarjetas ordenadas 'arreglar primero'. Para cada sección con puntos
perdidos, 'Texto actual' contra 'Propuesta optimizada' en su voz (el perfil de voz del estudio) y humanizada, con botón
'Copiar bloque' y aviso de que se pega a mano en LinkedIn."

## Contexto

El estudio de LinkedIn (funcionalidades 002 y 003) ayuda a escribir, publicar y medir posts en cinco fases: Estrategia,
Crear, Calidad, Comunidad y Métricas. Pero los posts llevan a la gente al perfil, y si el perfil se lee como un CV
("Desarrollador Java en X"), la visita no se convierte en mensaje. Falta un paso previo: revisar el perfil, saber
cuánto vale y qué arreglar primero, y tener el texto nuevo listo para pegar.

El portal no puede leer ni modificar el perfil de LinkedIn de nadie: la persona pega el texto y pega de vuelta las
propuestas a mano.

La rúbrica de la skill li-profile no tiene licencia, así que, por la constitución (contenido de terceros), no se copia:
el portal tiene su propia rúbrica de 12 criterios. La skill linkedin-profile-optimizer (licencia MIT, de Sergey Bulaev)
puede inspirar criterios y reglas, con atribución.

## Clarifications

### Session 2026-12-11

- Q: ¿Cómo se piden las propuestas optimizadas a la IA? → A: Todas en una acción: un botón "Proponer cambios" genera
  en una sola llamada las propuestas de todas las secciones que pierden puntos.
- Q: ¿Contra qué objetivo se califica el perfil? → A: Contra un campo obligatorio de la Fase 0, "Puesto o tema que
  buscas" (por ejemplo "Java Senior backend, remoto").
- Q: ¿Sirve el reparto de puntos propuesto para los 12 criterios? → A: Sí: titular 14, apertura del acerca de 10,
  cuerpo del acerca de 10, puesto actual 10, experiencias recientes 10, destacados 8, aptitudes 8, coherencia con el
  objetivo 8, recomendaciones 6, foto 6, banner 6 y URL personalizada 4.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Calificar el perfil y saber qué arreglar primero (Priority: P1)

Una persona entra al estudio y abre la Fase 0. Escribe el puesto o tema que busca y pega las secciones de su perfil actual en un formulario (titular, acerca
de, puesto actual, experiencias recientes, destacados, aptitudes, URL del perfil y recomendaciones) y marca las casillas
de la foto y del banner. Guarda, y luego pide "Calificar con IA". Ve un marcador grande con su calificación sobre 100 y
12 tarjetas, una por criterio, ordenadas de la que más puntos pierde a la que menos, cada una con sus puntos, lo que le
falta y por qué importa.

**Why this priority**: es el diagnóstico; sin calificación no se sabe qué reescribir ni en qué orden.

**Independent Test**: con IA conectada y el consentimiento del estudio aceptado, pegar un perfil de prueba y calificar
muestra el total sobre 100 y las 12 tarjetas en orden de puntos perdidos.

**Acceptance Scenarios**:

1. **Given** el perfil pegado y guardado, **When** la persona pide "Calificar con IA", **Then** ve el total sobre 100 y
   12 tarjetas cuyos puntos suman el total, ordenadas de más a menos puntos perdidos (empates en el orden de la rúbrica).
2. **Given** el perfil guardado pero sin pedir la calificación, **When** la persona solo ve la página o guarda cambios,
   **Then** no se hace ninguna llamada a la IA.
3. **Given** la persona sin IA conectada o sin el consentimiento del estudio, **When** abre la Fase 0, **Then** puede
   pegar y guardar su perfil, ve cómo conectar la IA o aceptar el consentimiento, y el botón de calificar no hace
   llamadas.
4. **Given** una calificación hecha, **When** la persona cambia el texto pegado y guarda, **Then** la calificación se
   marca "desactualizada" hasta que vuelva a calificar.
5. **Given** la foto y el banner marcados con casillas, **When** se califica, **Then** esos dos criterios se puntúan
   por las casillas, sin IA.

---

### User Story 2 - Ver la propuesta optimizada y copiarla (Priority: P2)

Con la calificación hecha, la persona pulsa "Proponer cambios" y, en una sola llamada a la IA, recibe una propuesta
para cada sección de texto con puntos perdidos. Para cada una ve lado a lado "Texto actual" y
"Propuesta optimizada", escrita en su voz (el perfil de voz que ya guardó en la Fase 1) y pasada por el humanizador del
estudio. Cada propuesta tiene un botón "Copiar bloque" y un aviso de que el cambio se pega a mano en LinkedIn.

**Why this priority**: es lo que convierte el diagnóstico en un perfil mejor; depende de la calificación.

**Independent Test**: con una calificación hecha, pulsar "Proponer cambios" muestra la comparativa de cada sección
con puntos perdidos, y "Copiar
bloque" deja el texto propuesto en el portapapeles.

**Acceptance Scenarios**:

1. **Given** una calificación con puntos perdidos en el titular, **When** la persona pulsa "Proponer cambios", **Then** ve para el titular
   "Texto actual" y "Propuesta optimizada" lado a lado en escritorio y una sobre otra en celular.
2. **Given** una propuesta visible, **When** pulsa "Copiar bloque", **Then** el texto propuesto queda en el
   portapapeles y ve la confirmación "Copiado".
3. **Given** cualquier propuesta, **Then** cerca de ella se lee que el portal no cambia su perfil y que debe pegarla a
   mano en LinkedIn.
4. **Given** una propuesta generada, **Then** respeta el límite de caracteres de LinkedIn para esa sección y la
   calificación del humanizador se muestra junto a ella.
5. **Given** una sección con todos sus puntos, **Then** no ofrece propuesta.
6. **Given** que la persona no tiene perfil de voz guardado, **When** pulsa "Proponer cambios", **Then** se le avisa que las
   propuestas saldrán con un tono neutro y se le ofrece ir a la Fase 1 a crear o importar su voz (por ejemplo desde un
   archivo `voice.md`).

---

### User Story 3 - Fase 0 en la barra del estudio (Priority: P3)

La Fase 0 aparece en la barra de fases antes de Estrategia, con el mismo diseño de las demás, y su indicador muestra la
última calificación (por ejemplo "perfil 62/100") o "sin calificar".

**Why this priority**: es la entrada a las historias 1 y 2; sin ella se llega solo por enlace directo.

**Independent Test**: abrir el estudio muestra seis pasos, el primero "Perfil" con el número 0 y su indicador.

**Acceptance Scenarios**:

1. **Given** el estudio, **When** la persona lo abre, **Then** la barra muestra la Fase 0 antes de Estrategia, con su
   número y su indicador, y las demás fases conservan sus números del 1 al 5.
2. **Given** la Fase 0 abierta, **Then** el resto de la pantalla del estudio (consentimiento, tablero) se ve igual que
   en las otras fases.

---

### User Story 4 - Borrar el perfil pegado (Priority: P4)

La persona puede borrar el texto pegado, la calificación y las propuestas cuando quiera.

**Why this priority**: es control de sus datos; no bloquea el uso.

**Independent Test**: borrar deja la Fase 0 vacía y la base sin el texto del perfil.

**Acceptance Scenarios**:

1. **Given** un perfil guardado y calificado, **When** la persona confirma "Borrar mi perfil pegado", **Then** se
   eliminan el texto, la calificación y las propuestas, y la Fase 0 vuelve al formulario vacío.

### Edge Cases

- Sin "Puesto o tema que buscas": se puede guardar el perfil, pero "Calificar con IA" pide llenarlo primero y no
  llama a la IA.
- Secciones vacías: un criterio sin texto pegado (por ejemplo sin recomendaciones) se califica con 0 y su tarjeta dice
  que falta, sin llamar a la IA por ese criterio.
- Texto demasiado largo: cada campo tiene un límite (el de LinkedIn más margen); si se excede, se avisa y no se guarda.
- Perfil en inglés o mezclado: la calificación funciona igual y cada propuesta sale en el idioma de su texto actual.
- La IA falla, tarda o responde algo inválido: se muestra un mensaje claro en español, no se guarda una calificación a
  medias y se puede reintentar.
- El proveedor rechaza la llave o se quedó sin saldo: se indica que revise Conectar, igual que en las otras fases.
- La persona retira el consentimiento del estudio: la calificación y las propuestas guardadas siguen visibles, pero no
  se pueden pedir nuevas.
- Doble clic en "Calificar con IA" o en "Proponer cambios": se hace una sola llamada.
- El texto pegado trae HTML o caracteres invisibles: se muestra como texto plano y la propuesta no lleva caracteres
  invisibles.
- Copiar en un navegador sin acceso al portapapeles: el texto queda seleccionado para copiarlo a mano.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El estudio MUST tener una Fase 0 "Perfil" antes de Estrategia en la barra de fases, con el número 0, su
  indicador ("sin calificar" o "perfil N/100") y el mismo diseño de las demás fases.
- **FR-002**: La Fase 0 MUST ofrecer un formulario con campos para: puesto o tema que busca (obligatorio para
  calificar), titular, acerca de, puesto actual, hasta tres
  experiencias recientes, destacados, aptitudes, URL del perfil y recomendaciones; y casillas para la foto y el banner.
- **FR-003**: El texto pegado MUST guardarse cifrado y asociado solo a su persona; nadie más lo ve.
- **FR-004**: El portal MUST usar una rúbrica propia de 12 criterios que suman 100 puntos, cada uno con su nombre,
  puntos máximos, qué pide para la calificación completa y por qué importa. MUST NOT copiar el texto de la rúbrica de
  li-profile. Si toma ideas de linkedin-profile-optimizer, MUST dar la atribución que pide su licencia MIT.
- **FR-005**: La foto y el banner MUST calificarse por las casillas de autoevaluación, sin IA. La URL del perfil MUST
  calificarse por reglas (si es personalizada o la que LinkedIn asigna), sin IA.
- **FR-006**: Los demás criterios MUST calificarse con la IA que la persona conectó en Conectar, solo cuando la persona
  pulsa "Calificar con IA" y con el consentimiento del estudio aceptado. Sin esa acción MUST NOT haber llamada a la IA,
  y MUST existir una prueba que lo demuestre.
- **FR-007**: El resultado MUST mostrar un marcador principal con el total sobre 100 y 12 tarjetas, una por criterio,
  ordenadas de más a menos puntos perdidos; cada tarjeta muestra puntos obtenidos y máximos, qué le falta y por qué
  importa.
- **FR-008**: Los puntos de cada criterio MUST quedar entre 0 y su máximo, y el total MUST ser la suma de los 12; si la
  IA devuelve otra cosa, la calificación se rechaza y no se guarda.
- **FR-009**: Con una calificación vigente, la persona MUST poder pulsar "Proponer cambios", que en una sola llamada a
  la IA genera una propuesta para cada sección de texto con puntos perdidos; MUST NOT haber esa llamada sin la acción.
- **FR-010**: La propuesta MUST escribirse en la voz guardada de la persona (Fase 1) cuando existe, en el idioma del
  texto actual, dentro del límite de caracteres de LinkedIn para esa sección, y pasar por el humanizador del estudio
  antes de mostrarse, con su calificación visible.
- **FR-011**: Cada propuesta MUST mostrarse junto al texto actual ("Texto actual" y "Propuesta optimizada"), lado a lado
  en escritorio y apilados en celular, con un botón "Copiar bloque".
- **FR-012**: La Fase 0 MUST mostrar un aviso claro de que el portal nunca cambia el perfil de LinkedIn y que las
  propuestas se pegan a mano.
- **FR-013**: Si la persona cambia el texto pegado después de calificar, la calificación y las propuestas MUST marcarse
  como desactualizadas hasta una nueva calificación.
- **FR-014**: La persona MUST poder borrar su perfil pegado, su calificación y sus propuestas, con confirmación.
- **FR-015**: Los registros del servidor MUST NOT incluir el texto del perfil ni las propuestas.
- **FR-016**: Todo el texto visible MUST estar en español y la Fase 0 MUST funcionar en escritorio y en celular, con
  teclado y lector de pantalla.

### Key Entities

- **Perfil pegado**: por persona; el puesto o tema que busca, el texto de cada sección (cifrado), las casillas de foto y banner, y cuándo se guardó
  por última vez.
- **Rúbrica**: los 12 criterios con su identificador, nombre, puntos máximos, cómo se califica (IA, casillas o reglas),
  qué pide y por qué importa. Es fija y parte del portal.
- **Calificación**: por persona; el total, los puntos y la nota de cada criterio, el proveedor de IA usado, cuándo se
  hizo y si está desactualizada.
- **Propuesta**: por sección calificada; el texto propuesto (cifrado), la calificación del humanizador y cuándo se
  generó.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una persona con IA conectada pasa de pegar su perfil a ver su calificación y las 12 tarjetas en menos de 3
  minutos.
- **SC-002**: En el 100 % de las calificaciones guardadas, los 12 criterios suman el total y cada uno queda dentro de su
  máximo.
- **SC-003**: Ninguna llamada a la IA ocurre sin que la persona pulse "Calificar con IA" o "Proponer cambios" (comprobado con
  pruebas automáticas).
- **SC-004**: Toda propuesta respeta el límite de caracteres de su sección y no contiene caracteres invisibles.
- **SC-005**: "Copiar bloque" deja en el portapapeles exactamente el texto de la propuesta, en escritorio y en celular.
- **SC-006**: Ningún texto del perfil ni de las propuestas aparece en los registros del servidor.

## Assumptions

- La Fase 0 es del perfil de la persona y no cambia por semana, a diferencia de las fases 1 a 5; el selector de semana
  no la afecta.
- La rúbrica es la confirmada en Clarifications; la coherencia mide si el perfil apunta al puesto o tema que la persona
  escribió.
- Se guarda solo la última calificación y sus propuestas, más el total anterior para mostrar el avance.
- El costo de IA de calificar y proponer corre a cargo de la llave de la persona, como en las otras fases; no se estima
  costo en pesos antes de llamar.
- El consentimiento del estudio (002) cubre enviar el perfil a la IA; su texto se amplía para mencionar el perfil, con
  nueva versión.
- El portal no lee el perfil de LinkedIn por enlace ni por Apify; solo usa lo que la persona pega.
