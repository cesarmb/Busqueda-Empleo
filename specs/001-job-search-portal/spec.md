# Feature Specification: Portal web de búsqueda de empleo multiportal

**Feature Branch**: `001-job-search-portal`

**Created**: 2026-11-26

**Status**: Draft

**Input**: User description: "Crear un sitio web para búsqueda de empleo en diferentes portales como LinkedIn, con barra lateral izquierda (Home, Buscar, Portales, Conectar, Cerrar sesión). Home: bienvenida. Buscar: filtros con los parámetros de la skill job-search-mx, resultados de la búsqueda, botón para descargar en Excel y botón para exportar a Google Sheets. Portales: lista de los portales de la skill con casillas para elegir dónde buscar. Conectar: lista de herramientas que necesita la skill, cada una con su botón para conectar (incluida Google Sheets). Cerrar sesión. Dos roles: administrador y usuario; el administrador además puede agregar o quitar portales y tiene un módulo para dar de alta usuarios, asignar permisos a las secciones del menú y dar de baja lógica a usuarios para que no puedan entrar."

## Clarifications

### Session 2026-11-26

- Q: ¿Dónde va a funcionar el sitio y quién va a entrar a él? → A: Publicado en internet para un grupo
  pequeño de personas invitadas (decenas).
- Q: ¿Qué decide lo que ve cada persona en el menú: el rol, los permisos por sección, o los dos? → A: Los
  dos: el rol fija el máximo de secciones y los permisos por sección lo recortan por persona.
- Q: Mientras corre una búsqueda larga, ¿qué pasa si el usuario cierra la página o se va a otra sección?
  → A: La búsqueda sigue en segundo plano y sus resultados quedan en un historial de búsquedas recientes
  (30 días).
- Q: ¿Cómo inician sesión las personas en el sitio? → A: Con su cuenta de Google; solo entran los correos
  que el administrador dio de alta.
- Q: Para calcular el ranking contra el CV, ¿se permite enviar el texto del CV y de las vacantes a un
  servicio externo de inteligencia artificial? → A: Sí, solo con consentimiento explícito del usuario y sin
  que el servicio guarde el CV ni lo use para entrenar. (Ajustada por la aclaración sobre llaves propias:
  la retención pasa a depender de la cuenta del usuario con su proveedor; ver FR-017e.)
- Q: Si OCC solo muestra vacantes ejecutando JavaScript, ¿se permite un navegador automatizado? → A: Sí,
  solo para OCC; los demás portales se leen sin navegador.
- Q: Cuando una persona pide que se eliminen sus datos, ¿qué pasa con su información personal? → A: La baja
  lógica bloquea el acceso y, a petición de la persona, el administrador elimina definitivamente su CV,
  historial, selección de portales y conexiones; la auditoría se conserva.
- Q: ¿El administrador necesita ver en el sitio un panel con el estado de funcionamiento? → A: Sí, un panel
  simple de salud por portal (éxitos, fallas y último error de los últimos 7 días), sin datos personales.
- Q: ¿Quién paga el servicio de IA del ranking? → A: Cada usuario conecta su propia llave de API; solo se
  permiten Claude (Anthropic), ChatGPT (OpenAI) y Gemini (Google).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Buscar vacantes con filtros y ver resultados (Priority: P1)

Un usuario que inició sesión entra a **Buscar**, define los parámetros de búsqueda (temas o palabras clave,
ventana de tiempo, modalidad, ubicación y piso salarial) y lanza la búsqueda. El sitio consulta los
portales que el usuario tiene seleccionados y muestra en la misma página una tabla de resultados con las
columnas fijas del proceso de búsqueda: Puesto, Empresa, Link, Modalidad, Ubicación, Sueldo, Publicada,
Tema, Idioma y Portal, ordenada de la más reciente a la más antigua.

Opcionalmente, el usuario sube su CV; entonces cada vacante recibe un Puntaje (0-100) de probabilidad de
entrevista y un "Por qué", y la tabla se ordena de mayor a menor puntaje.

**Why this priority**: es el propósito del sitio; sin búsqueda y resultados no hay valor que entregar.

**Independent Test**: con al menos un portal seleccionado y conectado, un usuario define filtros, busca y
ve una tabla de vacantes que cumple los filtros; se puede demostrar sin exportar ni administrar nada.

**Acceptance Scenarios**:

1. **Given** un usuario con sesión activa y dos portales seleccionados, **When** busca "Java" en los
   últimos 30 días, modalidad híbrida o remota en Ciudad de México, **Then** ve una tabla con vacantes de
   esos dos portales, cada una con su portal de origen, publicadas dentro de los últimos 30 días.
2. **Given** resultados que aparecen en dos portales para la misma empresa y puesto, **When** se muestra
   la tabla, **Then** la vacante aparece una sola vez y la columna Portal indica ambos portales.
3. **Given** una búsqueda en curso, **When** un portal tarda o falla, **Then** el usuario ve los resultados
   de los demás portales y un aviso que indica qué portal no respondió.
4. **Given** una búsqueda sin coincidencias, **When** termina, **Then** el usuario ve un mensaje claro de
   "sin resultados" y una sugerencia para ampliar los filtros.
5. **Given** un usuario sin ningún portal seleccionado, **When** intenta buscar, **Then** el sitio le indica
   que elija al menos un portal en **Portales** y no ejecuta la búsqueda.
6. **Given** un usuario que subió su CV, conectó su llave de Claude, ChatGPT o Gemini y dio su
   consentimiento, **When** termina la búsqueda, **Then** cada vacante muestra Ranking, Puntaje y Por qué, y
   la tabla aparece ordenada de mayor a menor puntaje.
7. **Given** un usuario que sube su CV pero no da su consentimiento, **When** termina la búsqueda, **Then**
   la tabla se muestra sin ranking y el CV no se envía a ningún servicio externo.
8. **Given** un usuario que no subió CV, **When** termina la búsqueda, **Then** la tabla se muestra sin
   columnas de ranking, ordenada de más reciente a más antigua.
9. **Given** una búsqueda en curso, **When** el usuario cierra la página y vuelve más tarde, **Then** la
   encuentra en su historial de búsquedas recientes, terminada y con sus resultados.

---

### User Story 2 - Iniciar y cerrar sesión con roles (Priority: P1)

Una persona con cuenta activa inicia sesión y ve la barra lateral izquierda solo con las secciones a las
que tiene permiso. El usuario ve Home, Buscar, Portales, Conectar y Cerrar sesión; el administrador ve
además Administrar portales y Administrar usuarios. Al elegir **Cerrar sesión**, la sesión termina y vuelve
a la pantalla de inicio de sesión. **Home** muestra solo una pantalla de bienvenida al portal.

**Why this priority**: el sitio es privado; nada puede usarse sin autenticación y control de acceso.

**Independent Test**: con una cuenta de usuario y otra de administrador, se verifica que cada una entra,
ve el menú que le corresponde, llega a Home y al cerrar sesión ya no puede abrir ninguna sección.

**Acceptance Scenarios**:

1. **Given** un correo dado de alta y activo con rol usuario, **When** inicia sesión con esa cuenta de
   Google, **Then** llega a Home con un mensaje de bienvenida y la barra lateral muestra solo las secciones
   permitidas.
2. **Given** una cuenta de Google cuyo correo no fue dado de alta, **When** intenta entrar, **Then** ve un
   mensaje genérico de acceso denegado que no revela qué correos existen, y no se crea ninguna cuenta.
3. **Given** una persona que cancela o rechaza el inicio de sesión en Google, **When** vuelve al sitio,
   **Then** sigue en la pantalla de inicio de sesión con un mensaje claro.
4. **Given** una sesión activa, **When** elige Cerrar sesión, **Then** vuelve a la pantalla de inicio y al
   intentar abrir cualquier sección se le pide iniciar sesión otra vez.
5. **Given** un usuario sin permiso para una sección, **When** intenta abrirla directamente por su
   dirección, **Then** se le niega el acceso y no ve su contenido.

---

### User Story 3 - Exportar resultados a Excel y a Google Sheets (Priority: P2)

Desde la tabla de resultados en **Buscar**, el usuario descarga los resultados como archivo de Excel o
los exporta a una hoja nueva de Google Sheets en su cuenta. El archivo y la hoja conservan las mismas
columnas y el mismo orden que la tabla.

**Why this priority**: el flujo actual del usuario termina en una hoja de cálculo; sin exportar, los
resultados se pierden al cerrar la página.

**Independent Test**: después de una búsqueda con resultados, descargar el Excel y exportar a Google
Sheets, y comprobar que ambos tienen el mismo número de filas y columnas que la tabla.

**Acceptance Scenarios**:

1. **Given** una tabla con 40 resultados, **When** el usuario elige Descargar Excel, **Then** recibe un
   archivo con encabezados y 40 filas idénticas a la tabla.
2. **Given** Google Sheets conectado, **When** elige Exportar a Google Sheets, **Then** se crea una hoja
   nueva cuyo título incluye la fecha de la búsqueda, y el sitio muestra el enlace para abrirla.
3. **Given** Google Sheets sin conectar, **When** elige Exportar a Google Sheets, **Then** el sitio le pide
   conectarlo en **Conectar** y no pierde los resultados mostrados.
4. **Given** una tabla vacía, **When** se muestra, **Then** los botones de exportar están deshabilitados.
5. **Given** hojas exportadas antes, **When** el usuario exporta otra vez, **Then** se crea una hoja nueva y
   las anteriores no se modifican.

---

### User Story 4 - Elegir los portales donde buscar (Priority: P2)

En **Portales**, el usuario ve la lista de portales disponibles (inicialmente OCC, Hireline, Indeed,
Michael Page, Computrabajo y LinkedIn) con una casilla por portal para incluirlo o excluirlo de sus
búsquedas. Cada portal muestra si requiere una conexión y si esa conexión está activa.

**Why this priority**: controla de dónde salen los resultados y evita buscar en portales sin conexión.

**Independent Test**: marcar solo dos portales, salir y volver a entrar, y comprobar que la selección se
conservó y que la siguiente búsqueda usa solo esos dos.

**Acceptance Scenarios**:

1. **Given** la lista de portales, **When** el usuario desmarca LinkedIn, **Then** sus siguientes búsquedas
   no incluyen LinkedIn y la selección se conserva entre sesiones.
2. **Given** un portal que requiere una conexión que el usuario no tiene activa, **When** lo marca, **Then**
   el sitio le avisa que debe conectarlo en **Conectar** antes de que ese portal aporte resultados.
3. **Given** un portal que el administrador desactivó, **When** el usuario abre Portales, **Then** ese portal
   ya no aparece en la lista ni se usa en búsquedas.

---

### User Story 5 - Conectar las herramientas necesarias (Priority: P2)

En **Conectar**, el usuario ve una lista de las herramientas que necesita la búsqueda (por ejemplo el
proveedor que lee LinkedIn e Indeed, Google Sheets para exportar y los proveedores de IA para el ranking:
Claude, ChatGPT y Gemini), cada una con su estado (conectada / sin conectar) y su botón **Conectar** o
**Desconectar**. Si conecta más de un proveedor de IA, elige cuál usar para el ranking.

**Why this priority**: sin estas conexiones algunos portales y la exportación a Google Sheets no funcionan.

**Independent Test**: conectar Google Sheets desde la lista, ver el estado cambiar a "conectada",
desconectarlo y verlo volver a "sin conectar".

**Acceptance Scenarios**:

1. **Given** una herramienta sin conectar, **When** el usuario elige Conectar y completa la autorización en
   el servicio externo, **Then** vuelve al sitio y la herramienta aparece como conectada.
2. **Given** una autorización cancelada o fallida, **When** vuelve al sitio, **Then** la herramienta sigue
   "sin conectar" y se muestra el motivo.
3. **Given** una herramienta conectada, **When** elige Desconectar, **Then** el sitio deja de usarla y los
   portales que dependen de ella se marcan como no disponibles.
4. **Given** una conexión que caducó, **When** el usuario busca o exporta, **Then** el sitio le indica que la
   vuelva a conectar, sin mostrar errores técnicos.

---

### User Story 6 - Administrar usuarios y permisos (Priority: P3)

El administrador, en **Administrar usuarios**, da de alta usuarios (nombre, correo, rol), asigna a cada
uno las secciones del menú que puede usar y da de baja lógica a usuarios. Un usuario dado de baja no puede
iniciar sesión, pero sus datos y su historial se conservan y el administrador puede reactivarlo.

**Why this priority**: necesario para operar con varias personas, pero el sitio puede probarse primero con
cuentas sembradas.

**Independent Test**: crear un usuario con permiso solo para Home y Buscar, entrar con él y ver solo esas
secciones; darlo de baja y comprobar que ya no puede entrar.

**Acceptance Scenarios**:

1. **Given** el administrador en Administrar usuarios, **When** da de alta a una persona con rol usuario y
   permisos para Home y Buscar, **Then** esa persona puede entrar y ve solo Home, Buscar y Cerrar sesión.
2. **Given** un usuario con sesión abierta, **When** el administrador lo da de baja, **Then** en su siguiente
   acción la sesión se cierra y ya no puede volver a entrar.
3. **Given** un usuario dado de baja, **When** el administrador lo reactiva, **Then** puede volver a entrar
   con sus permisos anteriores.
4. **Given** el único administrador activo, **When** intenta darse de baja o quitarse el rol, **Then** el
   sitio lo impide para que siempre quede al menos un administrador.
5. **Given** un correo ya registrado, **When** el administrador intenta darlo de alta otra vez, **Then** el
   sitio lo rechaza indicando que ya existe.
6. **Given** una persona con rol usuario, **When** el administrador edita sus permisos, **Then** las
   secciones Administrar portales y Administrar usuarios no se pueden asignar.
7. **Given** una persona que pidió borrar sus datos, **When** el administrador confirma la eliminación
   definitiva, **Then** su CV, historial, selección de portales y conexiones desaparecen, la cuenta no puede
   reactivarse y la auditoría registra la eliminación.

---

### User Story 7 - Administrar el catálogo de portales (Priority: P3)

El administrador, en **Administrar portales**, agrega (activa) o quita (desactiva) portales del catálogo
que ven todos los usuarios en **Portales**. El catálogo solo contiene portales que el sistema ya sabe
consultar; incorporar un portal realmente nuevo es una funcionalidad aparte que requiere desarrollo.

**Why this priority**: el catálogo inicial ya cubre los seis portales; agregar o quitar es mantenimiento.

**Independent Test**: quitar un portal del catálogo y comprobar que desaparece de la lista de un usuario;
volver a agregarlo y verlo reaparecer.

**Acceptance Scenarios**:

1. **Given** el catálogo con seis portales, **When** el administrador quita Michael Page, **Then** ningún
   usuario lo ve en Portales y las búsquedas dejan de incluirlo.
2. **Given** un portal quitado, **When** el administrador lo vuelve a agregar, **Then** reaparece para los
   usuarios, desmarcado por defecto.
3. **Given** el administrador abre Administrar portales, **When** revisa la lista, **Then** ve solo los
   portales que el sistema ya sabe consultar, cada uno con su estado activo o inactivo; no existe la opción
   de registrar un portal desconocido.
4. **Given** un portal que falló en sus últimas 3 consultas, **When** el administrador abre Administrar
   portales, **Then** ve ese portal marcado "con fallas", con sus conteos de los últimos 7 días y el último
   error, sin ningún dato personal de los usuarios.

---

### Edge Cases

- Un portal cambia su página o bloquea las consultas automáticas: el sitio muestra los resultados de los
  demás portales, marca ese portal como "con fallas" y no intenta saltarse bloqueos ni captchas.
- Una búsqueda devuelve cientos de resultados: la tabla los pagina de 50 en 50 sin congelar la
  página, y la exportación incluye todos, no solo la página visible.
- El costo por consulta de un proveedor de pago (por ejemplo el que lee LinkedIn) sería alto: antes de
  buscar más de 300 vacantes en ese proveedor, el sitio pide confirmación indicando el costo estimado.
- Dos administradores editan al mismo usuario a la vez: se conserva el último cambio guardado y se avisa al
  otro que los datos cambiaron.
- Fechas que un portal solo da como "hace 3 semanas": se muestran como aproximadas ("Hace ~3 semanas") y se
  marcan como tales en la exportación.
- Un usuario dado de baja tiene una exportación o búsqueda en curso: la operación se cancela y no se
  completa.
- El servicio de IA del ranking no responde, rechaza la llave o la cuenta del usuario no tiene saldo: la
  búsqueda se muestra sin ranking, con un aviso que dice qué pasó y la opción de volver a calcular el
  ranking más tarde.
- Un usuario sube su CV pero no tiene ningún proveedor de IA conectado: la búsqueda se muestra sin ranking
  y se le indica que conecte Claude, ChatGPT o Gemini en Conectar.
- Una conexión caduca a mitad de una búsqueda en segundo plano: los portales que dependen de ella se marcan
  como fallidos, la búsqueda termina con los demás y el historial indica qué conexión hay que renovar.
- Se intenta exportar con caracteres especiales o comas en los campos: el archivo conserva el texto exacto.

## Requirements *(mandatory)*

### Functional Requirements

**Acceso y navegación**

- **FR-001**: El sitio MUST requerir inicio de sesión para todas sus secciones salvo la pantalla de inicio
  de sesión.
- **FR-002**: El sitio MUST mostrar una barra lateral izquierda con las secciones Home, Buscar, Portales,
  Conectar y Cerrar sesión, más Administrar portales y Administrar usuarios para administradores, mostrando
  a cada persona solo las secciones a las que tiene permiso.
- **FR-003**: El sitio MUST bloquear el acceso a cualquier sección sin permiso aunque se abra directamente
  por su dirección.
- **FR-004**: El sitio MUST soportar dos roles: usuario y administrador; el administrador MUST tener todas
  las capacidades del usuario más la administración de portales y de usuarios.
- **FR-005**: Cerrar sesión MUST invalidar la sesión de inmediato; después, cualquier sección MUST pedir
  iniciar sesión otra vez.
- **FR-006**: Las sesiones inactivas MUST cerrarse automáticamente tras 30 minutos sin actividad.
- **FR-007**: El inicio de sesión MUST hacerse con la cuenta de Google de la persona; el sitio MUST NOT
  guardar contraseñas propias. Solo pueden entrar correos dados de alta por un administrador y con estado
  activo; cualquier otro correo MUST rechazarse con un mensaje genérico, sin crear cuenta.
- **FR-007a**: Iniciar sesión con Google solo identifica a la persona; MUST NOT dar acceso a su Google
  Sheets. La exportación requiere conectar Google Sheets por separado en Conectar.
- **FR-008**: Home MUST mostrar una pantalla de bienvenida con el nombre del usuario.
- **FR-008a**: Como el sitio está publicado en internet, todo acceso MUST hacerse por conexión cifrada; las
  peticiones sin cifrar MUST redirigirse a la versión cifrada o rechazarse.
- **FR-008b**: El sitio MUST NOT ser indexable por buscadores ni mostrar contenido alguno antes de iniciar
  sesión, salvo la pantalla de inicio de sesión.

**Búsqueda**

- **FR-009**: Buscar MUST ofrecer filtros para: temas o palabras clave (uno o varios, buscados por separado),
  ventana de tiempo (últimas 24 horas, 7, 15 o 30 días), modalidad (presencial, híbrido, remoto),
  ubicación y piso salarial mensual opcional.
- **FR-010**: Por defecto, los filtros MUST aplicar la regla geográfica del proceso actual: presencial e
  híbrido solo en la ubicación elegida (por defecto Ciudad de México) y remoto en cualquier parte de México.
- **FR-011**: La búsqueda MUST consultar únicamente los portales que el usuario tiene seleccionados y que
  están activos en el catálogo.
- **FR-012**: Los resultados MUST mostrarse en la misma página, con las columnas Puesto, Empresa, Link,
  Modalidad, Ubicación, Sueldo, Publicada, Tema, Idioma y Portal, ordenados de más reciente a más antiguo.
- **FR-012a**: La tabla de resultados MUST mostrar 50 filas por página con controles para ir a la página
  siguiente y anterior y el total de resultados; la paginación MUST NOT afectar a la exportación, que
  siempre incluye todas las filas.
- **FR-013**: Las fechas MUST mostrarse como AAAA-MM-DD cuando se conocen y como aproximadas ("Hace ~N
  semanas") cuando el portal no da la fecha exacta.
- **FR-014**: La columna Idioma MUST usar las etiquetas fijas del proceso: Inglés avanzado, Inglés
  intermedio-avanzado, Inglés intermedio, Inglés básico, el sufijo "(lectura técnica)", Inglés (nivel no
  especificado), No especifica y No verificado.
- **FR-015**: Las vacantes repetidas entre portales (misma empresa y mismo puesto normalizado) MUST
  mostrarse una sola vez, conservando la versión con más datos e indicando todos los portales de origen.
- **FR-016**: Si un portal falla o no responde, el sitio MUST mostrar los resultados de los demás y avisar
  qué portal falló.
- **FR-016f**: Cada portal MUST tener un límite de 150 segundos dentro de una búsqueda; si lo agota, se
  marca como fallido por tiempo agotado, se conservan los resultados que alcanzó a entregar y la búsqueda
  continúa con los demás portales. Esto aplica también cuando varias búsquedas esperan turno para el mismo
  portal.
- **FR-016a**: Una búsqueda iniciada MUST seguir ejecutándose aunque el usuario cierre la página, cambie de
  sección o cierre sesión; solo se cancela si el usuario la cancela, si su cuenta es dada de baja o si
  falla.
- **FR-016b**: Buscar MUST mostrar el historial de búsquedas recientes del usuario (últimos 30 días), con
  fecha, filtros, portales, estado (en curso, terminada, con fallas, cancelada) y número de resultados; abrir
  una búsqueda terminada MUST mostrar sus resultados y permitir exportarlos otra vez.
- **FR-016c**: Mientras una búsqueda está en curso, el usuario MUST ver su avance por portal y poder
  cancelarla.
- **FR-016d**: Cada usuario MUST poder tener como máximo 2 búsquedas en curso al mismo tiempo; si intenta
  iniciar otra, el sitio se lo impide e indica cuáles están en curso.
- **FR-016e**: El historial de un usuario MUST ser visible solo para ese usuario.
- **FR-017**: Buscar MUST permitir, de forma opcional, subir un CV (PDF) para rankear los resultados. Si no
  se sube CV, los resultados se muestran sin ranking. Si se sube, cada vacante MUST recibir un Puntaje
  (0-100) de probabilidad de entrevista y un "Por qué" con las razones concretas, y la tabla MUST agregar
  las columnas Ranking, Puntaje y Por qué, ordenada de mayor a menor puntaje.
- **FR-017a**: El ranking MUST aplicar los criterios del proceso actual: suben la tecnología central en el
  título, el nivel senior o líder, el sueldo sobre el piso, el sector que coincide con el CV, la
  publicación reciente y pocos postulantes; bajan el nivel junior o medio, el frontend obligatorio, un stack
  distinto, un inglés exigido mayor al del CV, el sueldo bajo el piso y la publicación vieja.
- **FR-017b**: Cuando el puntaje de una vacante se calcula solo con los datos de la tarjeta y no con la
  descripción completa, el "Por qué" MUST indicarlo, porque esos puntajes no son del todo comparables.
- **FR-017c**: El CV MUST usarse solo para el ranking del usuario que lo subió, MUST NOT ser visible para
  otros usuarios ni para el administrador, y el usuario MUST poder borrarlo cuando quiera.
- **FR-017d**: El ranking se calcula con un servicio de inteligencia artificial que recibe el CV y las
  vacantes, usando la llave de API que el propio usuario conectó. Los únicos proveedores permitidos son
  Claude (Anthropic), ChatGPT (OpenAI) y Gemini (Google). Sin un proveedor conectado, la búsqueda se muestra
  sin ranking y el sitio indica que puede conectar uno en Conectar.
- **FR-017d1**: Antes del primer ranking con cada proveedor, el sitio MUST pedir al usuario un
  consentimiento explícito que diga qué se envía, a qué proveedor y para qué; sin ese consentimiento MUST NOT
  enviarse nada y la búsqueda se muestra sin ranking.
- **FR-017e**: El sitio MUST pedir a cada proveedor, con las opciones que éste ofrezca, que no guarde la
  petición ni la use para entrenar. Como la llave es del usuario, cuánto tiempo retiene el proveedor los
  datos depende de los términos de la cuenta del usuario con ese proveedor; el texto de consentimiento MUST
  explicarlo y advertir que los planes gratuitos de algunos proveedores (por ejemplo Gemini) pueden usar los
  datos para mejorar sus modelos.
- **FR-017e1**: Si el usuario conecta más de un proveedor de IA, MUST elegir cuál usar para el ranking; el
  costo de cada ranking corre por cuenta de la cuenta del usuario con ese proveedor.
- **FR-017f**: El usuario MUST poder retirar su consentimiento en cualquier momento; a partir de ahí no se
  envía su CV y sus búsquedas se muestran sin ranking.
- **FR-017g**: El sitio MUST registrar cuándo dio y retiró cada usuario su consentimiento.

**Exportación**

- **FR-018**: Buscar MUST ofrecer un botón para descargar los resultados como archivo de Excel con las
  mismas columnas, orden y número de filas que la búsqueda completa.
- **FR-019**: Buscar MUST ofrecer un botón para exportar los resultados a una hoja nueva de Google Sheets,
  con un título que incluya los temas y la fecha, y mostrar el enlace a la hoja creada.
- **FR-020**: Exportar MUST crear siempre una hoja nueva y nunca modificar hojas exportadas antes.
- **FR-021**: Los botones de exportación MUST estar deshabilitados cuando no hay resultados.

**Portales**

- **FR-022**: Portales MUST listar los portales activos del catálogo con una casilla por portal, e indicar si
  cada portal requiere una conexión y si está activa.
- **FR-023**: La selección de portales MUST guardarse por usuario y conservarse entre sesiones.
- **FR-024**: El catálogo inicial MUST incluir OCC, Hireline, Indeed, Michael Page, Computrabajo y LinkedIn.
- **FR-024a**: Los portales se leen sin navegador automatizado, con una única excepción: OCC puede leerse
  con un navegador automatizado sin interfaz si su página no entrega las vacantes sin ejecutar
  JavaScript. Ese navegador MUST usarse solo para OCC, sin iniciar sesión, sin saltarse captchas ni
  bloqueos, con un máximo de una página abierta a la vez y respetando las mismas pausas que los demás
  portales. Si cualquier otro portal llegara a requerir navegador, se muestra como "no disponible" con el
  motivo y no aporta resultados.

**Conexiones**

- **FR-025**: Conectar MUST listar las herramientas externas que necesitan los portales y la exportación,
  cada una con su estado y su botón para conectar o desconectar.
- **FR-026**: Conectar una herramienta MUST hacerse mediante la autorización del propio servicio externo o
  con un token o llave de API que el usuario genera en ese servicio y puede revocar; el sitio MUST NOT pedir
  ni guardar contraseñas de esos servicios. Toda llave o token MUST validarse con el servicio antes de
  guardarse.
- **FR-027**: Las credenciales o autorizaciones de las herramientas MUST guardarse protegidas y nunca
  mostrarse en pantalla, en exportaciones ni en registros.
- **FR-028**: Las conexiones MUST ser personales: cada usuario conecta sus propias cuentas (su Google
  Sheets, su cuenta del proveedor que lee LinkedIn e Indeed, y su llave del proveedor de IA permitido por
  FR-017d para el ranking); las búsquedas y exportaciones de un usuario
  MUST usar solo sus conexiones, y ningún otro usuario, incluido el administrador, MUST poder usarlas.
- **FR-029**: Cuando una conexión caduca o se revoca (Google Sheets, Apify o una llave de IA), el sitio MUST
  marcarla como caducada y pedir reconectarla en lugar de fallar con errores técnicos.

**Administración**

- **FR-030**: Administrar portales MUST permitir al administrador activar (agregar) y desactivar (quitar)
  portales del catálogo de portales que el sistema ya sabe consultar; desactivar un portal MUST ocultarlo a
  todos los usuarios y excluirlo de las búsquedas sin borrar su historial. Registrar portales desconocidos
  queda fuera de esta versión.
- **FR-030a**: Administrar portales MUST mostrar, para cada portal, un panel de salud de los últimos 7 días:
  número de consultas correctas, número de consultas fallidas, fecha de la última consulta correcta y el
  último error con su fecha, descrito en lenguaje claro.
- **FR-030b**: El panel de salud MUST NOT mostrar datos personales: ni correos, ni filtros, ni resultados de
  los usuarios; solo conteos y errores por portal.
- **FR-030c**: Un portal cuyas últimas 3 consultas fallaron MUST marcarse en el panel y en Portales como
  "con fallas", sin desactivarse automáticamente.
- **FR-031**: Administrar usuarios MUST permitir dar de alta usuarios con nombre, correo y rol, rechazando
  correos ya registrados.
- **FR-032**: El administrador MUST poder asignar a cada usuario las secciones del menú que puede usar; los
  cambios MUST aplicarse en la siguiente acción del usuario.
- **FR-032a**: El rol fija el máximo de secciones posibles: rol usuario = Home, Buscar, Portales y Conectar;
  rol administrador = esas más Administrar portales y Administrar usuarios. Los permisos por sección solo
  pueden quitar secciones dentro de ese máximo; a un rol usuario MUST NOT poder asignársele una sección de
  administración. Cerrar sesión siempre está disponible y no es configurable.
- **FR-032b**: Al dar de alta a una persona, sus permisos MUST empezar con todas las secciones de su rol;
  al cambiar su rol, sus permisos MUST ajustarse al máximo del nuevo rol.
- **FR-032c**: Un administrador MUST conservar siempre la sección Administrar usuarios, para que nunca se
  quede sin poder administrar.
- **FR-033**: El administrador MUST poder dar de baja lógica a un usuario: la cuenta no puede iniciar
  sesión, sus sesiones abiertas se cierran y sus datos se conservan; también MUST poder reactivarla.
- **FR-033a**: A petición de la persona, el administrador MUST poder eliminar definitivamente sus datos
  personales: CV, consentimiento, historial de búsquedas y exportaciones, selección de portales y
  conexiones (revocando las autorizaciones en los servicios externos cuando sea posible). La cuenta queda
  dada de baja y sin datos recuperables; solo se conservan los registros de auditoría.
- **FR-033b**: La eliminación definitiva MUST pedir una confirmación que indique qué se borrará y que no se
  puede deshacer, y MUST quedar registrada en la auditoría.
- **FR-033c**: Una cuenta eliminada definitivamente MUST NOT poder reactivarse; si la persona vuelve, se le
  da de alta como cuenta nueva.
- **FR-034**: El sitio MUST impedir que se dé de baja o se quite el rol al último administrador activo.
- **FR-035**: El sitio MUST registrar las acciones de administración (altas, bajas, reactivaciones, cambios
  de permisos y de catálogo) con quién, qué y cuándo.

### Key Entities *(include if feature involves data)*

- **Usuario**: persona con acceso al sitio; nombre, correo de Google (único, identifica a la persona), rol (usuario o administrador),
  estado (activo, dado de baja o eliminado definitivamente), permisos por sección y fecha de alta.
- **Permiso de sección**: qué secciones del menú puede usar un usuario (Home, Buscar, Portales, Conectar,
  Administrar portales, Administrar usuarios), siempre dentro del máximo que permite su rol.
- **Portal**: fuente de vacantes del catálogo; nombre, si está activo, si requiere conexión y qué herramienta
  necesita.
- **Salud de portal**: por portal y día, consultas correctas, consultas fallidas y último error con su
  fecha; sin datos de usuarios.
- **Selección de portales**: qué portales del catálogo tiene marcados cada usuario.
- **Herramienta de conexión**: servicio externo que habilita un portal, la exportación o el ranking (Google
  Sheets, el proveedor que lee LinkedIn e Indeed, Claude, ChatGPT o Gemini); nombre, estado, el usuario
  dueño de la conexión y, para IA, si es el proveedor elegido para el ranking.
- **CV**: documento opcional que sube un usuario para rankear sus resultados; pertenece a un solo usuario y
  se puede borrar.
- **Ranking**: puntaje 0-100 y razones ("Por qué") de una vacante respecto al CV del usuario, e indicación
  de si se calculó con la descripción completa o solo con la tarjeta.
- **Consentimiento de CV**: si el usuario autorizó enviar su CV a un proveedor de IA concreto, cuándo lo
  dio y, si lo retiró, cuándo.
- **Búsqueda**: filtros usados, portales consultados, fecha y hora, usuario, estado (en curso, terminada,
  con fallas, cancelada), avance por portal y portales que fallaron; se conserva 30 días.
- **Vacante (resultado)**: Puesto, Empresa, Link, Modalidad, Ubicación, Sueldo, Publicada (y si es
  aproximada), Tema, Idioma y portales de origen.
- **Exportación**: tipo (Excel o Google Sheets), búsqueda de origen, fecha y, para Google Sheets, el enlace
  de la hoja creada.
- **Registro de auditoría**: acción de administración, quién la hizo, sobre qué y cuándo; se conserva
  incluso tras la eliminación definitiva de la persona afectada.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un usuario nuevo puede iniciar sesión, elegir portales, definir filtros y ver resultados en
  menos de 3 minutos sin ayuda.
- **SC-002**: Una búsqueda en todos los portales seleccionados muestra sus primeros resultados en menos de
  1 minuto y termina en menos de 3 minutos en el 95 % de los casos.
- **SC-003**: El 100 % de las exportaciones a Excel y a Google Sheets tienen exactamente las mismas filas y
  columnas que la búsqueda completa.
- **SC-004**: El 0 % de los intentos de abrir una sección sin permiso, o de entrar con una cuenta dada de
  baja, tiene éxito.
- **SC-005**: El administrador puede dar de alta un usuario con sus permisos en menos de 1 minuto, y la baja
  lógica surte efecto antes de la siguiente acción de ese usuario.
- **SC-006**: Ninguna vacante aparece duplicada en los resultados cuando la misma empresa y puesto vienen
  de dos portales.
- **SC-007**: Cuando falla un portal, el usuario sigue recibiendo los resultados de los demás en el 100 %
  de los casos.
- **SC-008**: El 90 % de los usuarios completa su primera búsqueda con exportación al primer intento.
- **SC-009**: El administrador puede identificar qué portal está fallando y desde cuándo en menos de 1
  minuto, sin revisar nada fuera del sitio.

## Assumptions

- El sitio se publica en internet, pero es privado: solo entran personas invitadas por un administrador
  (decenas de usuarios). Está en español y pensado para escritorio; el uso en celular es deseable pero no
  obligatorio en esta versión.
- Las cuentas se crean solo por un administrador dando de alta el correo de Google de la persona; no hay
  registro abierto ni contraseñas propias del sitio. Existe un administrador inicial sembrado con su correo.
- Todas las personas invitadas tienen una cuenta de Google.
- Los parámetros, columnas, etiquetas de idioma, reglas de deduplicación y el catálogo inicial de portales
  son los definidos en la skill job-search-mx a la fecha 2026-11-26; el sitio reproduce ese proceso, no lo
  sustituye por otro.
- La consulta a LinkedIn se hace solo mediante un proveedor externo autorizado que lee el listado público,
  nunca con la cuenta personal de LinkedIn del usuario; el sitio no intenta saltarse bloqueos ni captchas de
  ningún portal.
- OCC, Hireline, Michael Page y Computrabajo se consultan como sitios públicos y no requieren conexión;
  Indeed, LinkedIn y Google Sheets sí la requieren.
- El costo de los proveedores de pago (Apify y el proveedor de IA del ranking) corre por cuenta de cada
  usuario, porque cada quien usa sus propias conexiones; el sitio no tiene llaves propias de IA.
- El CV se acepta en PDF de hasta 5 MB; el último CV subido se conserva para el siguiente ranking hasta que
  el usuario lo borre o suba otro.
- Los resultados de cada búsqueda se conservan 30 días para poder volver a exportarlos; después se borran.
- Los registros de auditoría se conservan al menos 1 año.
- La baja de usuarios es lógica por defecto; la eliminación definitiva de datos personales solo ocurre a
  petición de la persona, la ejecuta un administrador y conserva únicamente la auditoría. La persona hace su
  petición por fuera del sitio (por ejemplo, por correo al administrador).
