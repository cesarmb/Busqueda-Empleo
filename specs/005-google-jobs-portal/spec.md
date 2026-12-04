# Feature Specification: Google Empleos como séptimo portal

**Feature Branch**: `005-google-jobs-portal`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "Agregar 'Google Empleos' como séptimo portal de búsqueda, para traer las vacantes de JobLeads
(cuyo sitio está protegido por la verificación anti-bots de Cloudflare y no tiene actor de Apify) y de otras bolsas y
páginas de empresas que Google junta. Se usa un actor de Apify con la cuenta de cada persona, como Indeed y LinkedIn.
Respetar los filtros, mostrar por qué bolsa llegó cada vacante, quitar duplicados, convertir sueldo anual y fecha
relativa, estimar el costo antes de buscar, mostrarlo en Portales y en la consola, y migrar sin borrar en cascada.
Decidir qué hacer con las vacantes sin enlace para postularse."

## Contexto

La persona quiere las vacantes de JobLeads, que en México tiene muchas de Java. JobLeads no se puede leer
directamente porque bloquea cualquier lectura automática con una verificación anti-bots, y el portal no se la salta.
Google Empleos sí junta esas vacantes ("a través de JobLeads") junto con las de otras bolsas y páginas de empresas, y
hay un servicio de un tercero en Apify que lo lee.

La prueba del 2026-12-03, con "java", Ciudad de México y la última semana, trajo 23 vacantes en 10 segundos. De ellas,
19 llegaron "a través de JobLeads", 3 de LinkedIn y 1 de Indeed, y la corrida costó alrededor de US$0.02. Cada vacante
trae:
- título, empresa, ubicación, tipo de jornada y descripción;
- sueldo anual en pesos (por ejemplo "De $600 k a $900 k por año");
- fecha relativa (por ejemplo "hace 3 días");
- la bolsa por la que llegó.

El enlace para postularse no siempre llega: faltó en 12 de las 19 vacantes de JobLeads.

## Clarifications

### Session 2026-12-03

- Q: ¿Qué se hace con las vacantes que llegan sin enlace para postularse? → A: Se muestran con un enlace a su
  búsqueda en Google Empleos (título y empresa), marcado "buscar en Google". No se paga por pedir detalles.
- Q: Cuando la vacante trae enlace (una redirección de Google que puede caducar), ¿cuál es el principal? → A: El de
  postulación de su bolsa (por ejemplo JobLeads), con el de búsqueda en Google guardado al lado como respaldo.
- Q: ¿Google Empleos queda elegido de inicio para quien tiene Apify? → A: No. Cada persona lo activa en Portales; nadie
  gasta saldo de Apify sin decidirlo.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Buscar también en Google Empleos (Priority: P1)

Una persona con Apify conectado elige Google Empleos en Portales y lanza una búsqueda. Google Empleos aparece en la
consola de avance con su barra, igual que los demás portales. Al terminar, sus vacantes se suman a las de los otros
portales, cada una con la bolsa por la que llegó (por ejemplo "vía JobLeads"), y entran al ranking con el CV como las
demás.

**Why this priority**: es el objetivo de la funcionalidad, traer las vacantes de JobLeads que hoy faltan.

**Independent Test**: con Apify conectado y solo Google Empleos elegido, una búsqueda de "java" en Ciudad de México
trae vacantes con su bolsa de origen, y con ranking se califican.

**Acceptance Scenarios**:

1. **Given** Apify conectado y Google Empleos elegido, **When** la persona busca, **Then** la consola muestra Google
   Empleos buscando y luego "listo, N vacantes", y la tabla muestra esas vacantes.
2. **Given** una vacante que llegó "a través de JobLeads", **When** se muestra en la tabla, **Then** dice que vino
   vía JobLeads.
3. **Given** una búsqueda con ranking, **When** terminan los portales, **Then** las vacantes de Google Empleos se
   califican con el CV junto con las demás.
4. **Given** una persona sin Apify conectado, **When** abre Portales, **Then** Google Empleos aparece con el aviso de
   que necesita Apify, igual que Indeed y LinkedIn hoy. Puede marcarlo, pero la búsqueda no lo consulta hasta que
   conecte Apify.

---

### User Story 2 - Respetar los filtros y no repetir vacantes (Priority: P1)

Las vacantes de Google Empleos cumplen los filtros de la búsqueda (tema, ventana de días, modalidades, ubicación y piso
salarial). Si una ya llegó por otro portal, no se repite.

**Why this priority**: sin filtros ni duplicados, el portal ensuciaría la búsqueda en lugar de ayudar.

**Independent Test**: una búsqueda de los últimos 7 días no trae vacantes de hace dos semanas; una vacante que llega
por LinkedIn y por Google Empleos aparece una sola vez.

**Acceptance Scenarios**:

1. **Given** una ventana de 7 días, **When** Google Empleos trae una vacante de "hace 10 días", **Then** no se muestra.
2. **Given** una vacante con "De $600 k a $900 k por año", **When** se guarda, **Then** su sueldo se entiende como
   $50,000 a $75,000 al mes para el piso salarial, y se muestra el texto original.
3. **Given** la misma vacante (misma empresa y título) que llega por LinkedIn y por Google Empleos, **When** se juntan
   los resultados, **Then** aparece una sola vez y conserva ambos portales.
4. **Given** solo la modalidad remota, **When** se busca, **Then** Google Empleos busca vacantes remotas en México y no
   las limita a la ciudad de la búsqueda.

---

### User Story 3 - Saber cuánto cuesta antes de buscar (Priority: P2)

Antes de lanzar la búsqueda, el estimado de costo de Apify que ya muestra el portal incluye a Google Empleos.

**Why this priority**: el gasto corre por cuenta de la persona y la constitución exige que sepa cuánto va a gastar.

**Independent Test**: con Google Empleos elegido, el estimado sube lo que corresponde a sus corridas; sin él, no
cambia.

**Acceptance Scenarios**:

1. **Given** Google Empleos elegido, **When** la persona ve el formulario de búsqueda, **Then** el estimado incluye
   las corridas de Google Empleos por tema y modalidad.
2. **Given** Google Empleos no elegido, **When** ve el estimado, **Then** no incluye nada de Google Empleos.

---

### Edge Cases

- **Vacante sin enlace para postularse**: es lo que pasó con 12 de las 19 de JobLeads. Se muestra con un enlace a la
  búsqueda de esa vacante en Google Empleos (título y empresa), marcado como "buscar en Google".
- **El enlace de la bolsa es una redirección de Google y puede caducar**: se guarda completo, con el dominio de
  Google, como enlace principal. Al lado va el de búsqueda en Google, por si el primero ya no sirve. El portal no
  sigue ni resuelve la redirección por su cuenta.
- **Sueldo en otra moneda o por hora**: si no es anual en pesos, se muestra el texto, pero no se usa para el piso
  salarial.
- **Fecha relativa que no se entiende** (por ejemplo "hace más de 30 días" o vacía): se toma como aproximada, como en
  los demás portales.
- **El servicio de Apify falla, se agota el tiempo o se acaba el saldo**: Google Empleos se marca como fallido en la
  consola con el mismo tipo de mensaje que Indeed y LinkedIn, y los demás portales siguen.
- **Apify caducado**: se avisa como en los otros portales de Apify, para reconectar en Conectar.
- **La misma vacante llega por dos bolsas dentro de Google Empleos**: aparece una sola vez.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Portales MUST mostrar Google Empleos con su descripción, el aviso de que requiere Apify y la
  posibilidad de elegirlo o quitarlo, igual que Indeed y LinkedIn. No queda elegido de inicio para nadie, ni para
  quien ya tiene Apify.
- **FR-002**: La búsqueda MUST consultar Google Empleos con el servicio de Apify de un tercero, usando la cuenta de
  Apify de la persona, solo cuando la persona lanza la búsqueda y tiene Google Empleos elegido.
- **FR-003**: El portal MUST NOT saltarse ninguna verificación anti-bots ni leer JobLeads directamente.
- **FR-004**: Cada vacante MUST guardar la bolsa por la que llegó ("JobLeads", "LinkedIn", "Indeed"…) y mostrarla en la
  tabla.
- **FR-005**: Las vacantes MUST cumplir la ventana de días, las modalidades, la ubicación y el tema de la búsqueda.
  La fecha relativa se convierte en fecha de México.
- **FR-006**: El sueldo anual en pesos MUST convertirse a mensual para el piso salarial. El texto original se muestra
  tal cual.
- **FR-007**: Las vacantes duplicadas con otros portales (o dentro de Google Empleos) MUST juntarse con la misma regla
  que ya usa el portal.
- **FR-008**: El estimado de costo de Apify antes de buscar MUST incluir las corridas de Google Empleos.
- **FR-009**: Google Empleos MUST aparecer en la consola de avance con su barra y en el resumen de portales
  terminados.
- **FR-010**: Si el servicio falla, se agota el tiempo, se acaba el saldo o el token caducó, Google Empleos MUST
  marcarse como fallido con el mensaje que ya usan los portales de Apify, sin detener a los demás.
- **FR-011**: Una vacante sin enlace para postularse MUST mostrarse con un enlace a su búsqueda en Google Empleos
  (título y empresa), marcado "buscar en Google". Una vacante con enlace MUST usar como principal el de su bolsa y
  mostrar al lado el de búsqueda en Google como respaldo.
- **FR-012**: Agregar el portal MUST conservar intactas las selecciones de portales, las búsquedas y las vacantes que
  ya existen.
- **FR-013**: Las vacantes de Google Empleos MUST entrar al ranking con el CV y a la exportación a Excel y Google
  Sheets como las demás, con la bolsa de origen.
- **FR-014**: Toda la interfaz nueva MUST estar en español, con el diseño actual, y cumplir la revisión de
  accesibilidad en escritorio y celular.

### Key Entities

- **Portal Google Empleos**: un portal más del catálogo. Requiere la conexión de Apify, está activo y es seleccionable
  por cada persona.
- **Vacante**: suma la bolsa de origen (por ejemplo "JobLeads") y un enlace de respaldo (su búsqueda en Google
  Empleos) cuando llega por Google Empleos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una búsqueda de "java" en Ciudad de México en la última semana, con Google Empleos elegido, trae al menos
  15 vacantes vía JobLeads que hoy no aparecen.
- **SC-002**: El 100 % de las vacantes de Google Empleos mostradas cumplen la ventana de días de la búsqueda.
- **SC-003**: Ninguna vacante aparece dos veces en la tabla cuando llega por Google Empleos y por otro portal.
- **SC-004**: El gasto real de Google Empleos en una búsqueda nunca supera el estimado que se mostró antes de buscar.
  El estimado es un techo: supone el máximo de vacantes por corrida.
- **SC-005**: Google Empleos termina en menos de 60 segundos en una búsqueda típica.
- **SC-006**: Después de la actualización, el 100 % de las selecciones de portales, búsquedas y vacantes que ya
  existían siguen igual.

## Assumptions

- Se usa el servicio `crw/google-jobs-scraper` de Apify, elegido en la prueba del 2026-12-03 frente a otros dos: uno
  falló y otro trajo datos incompletos. Si deja de funcionar, se cambia por otro en un cambio aparte.
- Ventana de días: el servicio filtra por "semana", "dos semanas" y "mes". El portal pide la más cercana que cubra la
  ventana y luego filtra por fecha exacta.
- Remoto: se busca "remoto" en México sin ciudad, como ya hace OCC con "home office".
- Hasta 50 vacantes por corrida, como los demás portales de Apify, y sin pedir los detalles de cada vacante (opción
  de pago del servicio).
- La bolsa de origen se guarda tal como la nombra Google ("a través de JobLeads" → "JobLeads").
- Fuera de alcance: leer JobLeads directamente, seguir los enlaces de Google para obtener el enlace final, elegir otro
  país que no sea México y pedir los detalles de pago de cada vacante.
