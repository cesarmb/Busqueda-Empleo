# Portal de búsqueda de empleo

Sitio web privado para buscar vacantes en varios portales de México a la vez (OCC, Hireline, Indeed,
Michael Page, Computrabajo y LinkedIn), filtrarlas, rankearlas contra el CV de cada persona con su propia
llave de IA y exportarlas a Excel o Google Sheets. Solo entran las personas que da de alta un administrador.

La especificación completa está en [specs/001-job-search-portal/](specs/001-job-search-portal/): el spec,
el plan, el modelo de datos, los contratos y la guía de validación ([quickstart.md](specs/001-job-search-portal/quickstart.md)).

## Requisitos

- Node.js 24 o superior y npm.
- Un proyecto de Google Cloud con una credencial OAuth (ver abajo).
- Para OCC, LinkedIn, Indeed y Google Empleos, cada persona conecta su propia cuenta de Apify desde la pantalla
  Conectar. Sin Apify, OCC intenta la lectura directa, que hoy suele quedar bloqueada por la verificación anti-bots
  de OCC.
- **Google Empleos** trae las vacantes de **JobLeads** y de otras bolsas que reúne Google, con el actor
  `crw/google-jobs-scraper` de Apify. JobLeads no se lee directamente: su sitio bloquea toda lectura automática y el
  portal no se salta esa verificación. Cada vacante dice por qué bolsa llegó ("vía JobLeads") y lleva al lado
  "buscar en Google" por si su enlace de redirección vence. Cuesta unos US$0.005 por vacante (el estimado antes de
  buscar supone 50 por corrida) y no queda elegido de inicio en Portales.
- Para el ranking y el estudio, cada persona conecta su propia llave de Claude, ChatGPT, Gemini u OpenRouter. El
  sitio no tiene llaves de IA propias.
- Con **OpenRouter**, la persona escribe en Conectar, junto a su llave, el modelo que quiere (`autor/modelo`). El
  sitio lo revisa sin gastar saldo y solo lo acepta si no es gratuito (`:free`), lee el PDF del CV por sí mismo y
  tiene al menos un servidor que no guarda los datos (ni para revisar abusos), no entrena con ellos y respeta la
  respuesta JSON estricta. Cada petición lleva la lista exacta de esos servidores; si OpenRouter no deja
  confirmarlos, no se envía nada. Su guía está en Conectar → OpenRouter → Ver guía.

## Configurar Google Cloud

1. En [Google Cloud Console](https://console.cloud.google.com/), crea un proyecto (o usa uno existente).
2. En **APIs y servicios → Biblioteca**, habilita **Google Drive API** y **Google Sheets API** (las usa la
   exportación a Google Sheets).
3. En **APIs y servicios → Pantalla de consentimiento de OAuth**, configura la aplicación:
   - Tipo de usuario **Externo**; mientras esté en modo de prueba, agrega como usuarios de prueba los
     correos de las personas invitadas.
   - Permisos: `openid`, `email`, `profile` y `https://www.googleapis.com/auth/drive.file`. Este último solo
     da acceso a las hojas que crea el sitio, nunca al resto del Drive.
4. En **APIs y servicios → Credenciales**, crea una **ID de cliente de OAuth** de tipo **Aplicación web** con
   estas dos URI de redireccionamiento autorizadas (cambia el dominio por el tuyo):
   - `https://empleo.ejemplo.mx/auth/google/callback` (inicio de sesión)
   - `https://empleo.ejemplo.mx/connect/google/callback` (conectar Google Sheets)

   Para desarrollo agrega también `http://localhost:3000/auth/google/callback` y
   `http://localhost:3000/connect/google/callback`.
5. Copia el ID y el secreto del cliente a `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.

## Variables de entorno

Copia [.env.example](.env.example) a `.env` y llénalo. El archivo `.env` nunca se versiona.

| Variable | Para qué sirve |
|---|---|
| `PUBLIC_BASE_URL` | Dirección pública del sitio, por ejemplo `https://empleo.ejemplo.mx`. Con `http://localhost` el sitio corre en modo desarrollo (sin exigir HTTPS). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Credencial OAuth de Google para iniciar sesión y conectar Google Sheets. |
| `DATA_ENCRYPTION_KEY` | 32 bytes aleatorios en base64. Cifra el CV, los tokens y las llaves guardadas. Si se pierde, esos datos no se pueden recuperar. |
| `SEED_ADMIN_EMAIL` | Correo de Google del primer administrador; se crea al arrancar si no existe. |
| `DATABASE_PATH` | Ruta del archivo SQLite. En Docker es `/data/job-search.sqlite`. |
| `OPENAI_RANKING_MODEL`, `GEMINI_RANKING_MODEL` | Modelo que se usa cuando la persona elige ChatGPT o Gemini para el ranking. Con Claude se usa `claude-opus-5-5`; con OpenRouter, el que eligió cada persona. |
| `PORT` | Puerto del servidor (3000 por omisión). |
| `BACKUP_PASSPHRASE` | Solo para el respaldo: contraseña con la que se cifra (al menos 12 caracteres). |
| `SITE_DOMAIN` | Solo para el despliegue con Caddy: el dominio público, igual al de `PUBLIC_BASE_URL`. |

Genera la llave de cifrado con:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

## Fuentes

El diseño usa **General Sans** (texto) y **JetBrains Mono** (datos), alojadas en el propio sitio porque la
política de seguridad no permite cargarlas de fuera. No están en el repositorio: la licencia de General Sans
(ITF Free Font License) permite alojarla en tu sitio pero no redistribuirla. Sin ellas el sitio funciona con
la fuente del sistema. Para instalarlas en `public/fonts/`:

1. General Sans: descarga el paquete de [Fontshare](https://www.fontshare.com/fonts/general-sans) y copia
   `Fonts/WEB/fonts/GeneralSans-Variable.woff2` a `public/fonts/GeneralSans-Variable.woff2`.
2. JetBrains Mono (OFL 1.1):

   ```powershell
   Invoke-WebRequest https://cdn.jsdelivr.net/npm/@fontsource-variable/jetbrains-mono@5.3.0/files/jetbrains-mono-latin-wght-normal.woff2 -OutFile public/fonts/JetBrainsMono-Variable-latin.woff2
   ```

La imagen de Docker las incluye si están en `public/fonts/` al construirla.

## Desarrollo

```powershell
npm ci
```

```powershell
npm run dev
```

El sitio queda en `http://localhost:3000`. Al arrancar aplica las migraciones, siembra los seis portales y
crea al administrador de `SEED_ADMIN_EMAIL`.

Puertas de calidad (las exige la constitución del proyecto):

```powershell
npm run typecheck
```

```powershell
npm run lint
```

```powershell
npm run test:coverage
```

## Despliegue

El sitio corre en un contenedor detrás de [Caddy](https://caddyserver.com/), que obtiene el certificado
HTTPS solo. Hace falta un servidor con Docker, los puertos 80 y 443 abiertos y el dominio apuntando a él.

```powershell
docker compose -f deploy/compose.yaml --env-file .env up -d --build
```

- [Dockerfile](Dockerfile): Node 24, solo dependencias de producción, usuario sin privilegios y el volumen
  `/data` para el archivo SQLite.
- [deploy/Caddyfile](deploy/Caddyfile): HTTPS automático y la cabecera `X-Forwarded-Proto`, que el sitio usa
  para redirigir todo a HTTPS.
- [deploy/compose.yaml](deploy/compose.yaml): el portal y Caddy, con volúmenes persistentes.

El sitio es un solo proceso: la cola de búsquedas vive en memoria y se recupera de SQLite al reiniciar. No
lo escales a varias réplicas.

## Respaldo diario

Todo el estado está en el archivo SQLite. El CV, los tokens y las llaves ya van cifrados dentro, pero el
archivo tiene también correos, búsquedas y la auditoría, así que el respaldo se cifra completo (AES-256-GCM
con una llave derivada de una contraseña) y se guarda fuera del servidor.

Define `BACKUP_PASSPHRASE` (al menos 12 caracteres, distinta de `DATA_ENCRYPTION_KEY`) en el `.env` del
servidor y guárdala también fuera de él: sin ella no se puede restaurar.

1. Respalda sin detener el sitio. La herramienta hace una copia consistente con `VACUUM INTO`, la cifra y
   borra la copia en claro:

   ```powershell
   docker compose -f deploy/compose.yaml exec app node dist/src/tools/backup.js backup /data/respaldo.enc
   ```

2. Saca el archivo del servidor a un almacenamiento externo:

   ```powershell
   docker compose -f deploy/compose.yaml cp app:/data/respaldo.enc ./respaldo.enc
   ```

Programa los dos pasos una vez al día con el programador de tareas del servidor y conserva al menos 7 copias.

### Restaurar

1. Detén el sitio:

   ```powershell
   docker compose -f deploy/compose.yaml stop app
   ```

2. Copia el respaldo al volumen y descífralo sobre la base, con la misma contraseña:

   ```powershell
   docker compose -f deploy/compose.yaml cp ./respaldo.enc app:/data/respaldo.enc
   ```

   ```powershell
   docker compose -f deploy/compose.yaml run --rm app sh -c "rm -f /data/job-search.sqlite-wal /data/job-search.sqlite-shm && node dist/src/tools/backup.js restore /data/respaldo.enc /data/job-search.sqlite"
   ```

3. Arranca con la **misma** `DATA_ENCRYPTION_KEY` de cuando se hizo el respaldo; con otra, el CV, los tokens y
   las llaves no se podrán leer:

   ```powershell
   docker compose -f deploy/compose.yaml start app
   ```

4. Entra como administrador y revisa que estén las personas y las búsquedas recientes.

Si la contraseña no coincide o el archivo está dañado, la herramienta lo dice y no escribe nada. Prueba la
restauración una vez antes de abrir el sitio a invitados.

## Retención de datos

Una purga diaria borra búsquedas, vacantes y exportaciones de más de 30 días, eventos de salud de portales de
más de 30 días, sesiones vencidas y estados de OAuth caducados. La auditoría se conserva. El CV, el
consentimiento y las conexiones quedan hasta que la persona los borre o un administrador elimine sus datos.

En el estudio de LinkedIn, la purga diaria borra los planes semanales y los borradores no aprobados 90 días
después de que termina su semana. El perfil de voz y las historias del Story Bank quedan hasta que la persona los
borre. Los datos de otras personas que trae el estudio (quién interactuó, comentarios recibidos y los comentarios y
respuestas propios, que guardan el texto ajeno) se borran a los 30 días; las métricas, junto con su post.

## Estudio de LinkedIn

La sección **LinkedIn** (permiso propio en Administrar usuarios) organiza la semana en fases numeradas de 0 a 5, con
un tablero debajo (Plan → Borrador → Calidad → Aprobado → Publicado → Medido):

0. **Perfil**: pegas las secciones de tu perfil de LinkedIn (titular, acerca de, puesto actual, hasta 3 experiencias,
   destacados, aptitudes, URL y recomendaciones) y el puesto que buscas, y marcas unas casillas sobre tu foto y tu
   banner. "Calificar con IA" da un total sobre 100 con una rúbrica propia de 12 criterios y muestra una tarjeta por
   criterio, primero las que más puntos pierden. "Proponer cambios" reescribe, en una sola llamada y con tu voz, las
   secciones que pierden puntos, lado a lado con tu texto actual y con "Copiar bloque". El portal nunca cambia tu
   perfil: las mejoras se pegan a mano en LinkedIn. Lo pegado se guarda cifrado y se puede borrar.
1. **Estrategia**: perfil de voz (importa y exporta `voice.md`), entrevista con la IA que guarda historias en el
   Story Bank, y plan semanal de 7 días con 10 cuentas para interactuar (importa y exporta `plan.md`). Cada día
   con post crea una tarjeta en el tablero.
2. **Creación**: un post a partir de una idea o de una tarjeta, con una de 21 fórmulas de gancho. La IA propone 3
   ganchos y un borrador con tu voz y tus historias; la vista previa marca dónde LinkedIn corta con "…ver más".
3. **Calidad**: el humanizador califica de 0 a 100 con cinco indicadores (Ritmo, Datos concretos, Frases de
   relleno, Huella tipográfica y Naturalidad), sin IA y sin costo. Se aprueba con 70 o más y ningún indicador
   debajo de 55, o con una excepción explicada. Un post aprobado se **programa** en LinkedIn con Publora: primero
   se ve el texto exacto, la cuenta y la fecha y hora (las del plan, en hora de México); se puede mover o cancelar
   hasta que salga. Cada 15 minutos el sitio revisa si ya salió y lo pasa a Publicado con su enlace.
4. **Comunidad**: comentar posts de las cuentas del plan y responder los comentarios de tus posts. La IA propone de 1
   a 3 textos con tu voz y su nota (comentarios sin mínimo de frases); publicas solo el que eliges, o lo copias y lo
   marcas como hecho. Una meta semanal (15 por omisión) se ve en la barra.
5. **Métricas**: impresiones, reacciones, comentarios y compartidos de cada post publicado, el total de la semana y
   la comparación por fórmula y por tipo de contenido. Incluye **quién interactuó**, clasificado por su titular
   (reclutador, posible cliente, colega), con un seguimiento sugerido y "Agregar a mis cuentas" del plan siguiente.

- **Publicar en LinkedIn** es un permiso aparte en Administrar usuarios (lo tienen los administradores). Sin él, todo
  funciona en copiar y pegar. Se conecta en Conectar con tu llave de Publora y eligiendo tu cuenta de LinkedIn; el
  plan gratuito de Publora permite 15 posts al mes, 3 programados a la vez y hasta 7 días hacia adelante.
- **Costo**: solo los botones marcados con 💲 gastan saldo: tu IA ("Calificar con IA", "Proponer cambios", "Generar",
  "Siguiente pregunta", "Proponer comentarios", "Proponer respuesta", "Clasificar con IA") o tu cuenta de Apify (traer un post, posts recientes,
  comentarios, métricas de respaldo y quién interactuó, con el costo aproximado en el botón). Antes de usar la IA hay
  que aceptar el consentimiento del estudio, aparte del del ranking.
- **Nada sale sin tu confirmación**: los botones que publican lo avisan ("se publica en LinkedIn"). Una prueba
  recorre cada ruta que cuesta o publica y comprueba que sin confirmación no llama a nada.
- **Privacidad**: el perfil pegado, la voz, las historias, los planes, los borradores y los datos de otras personas se guardan cifrados,
  igual que el CV, y no aparecen en los registros. A la IA, el texto ajeno le llega marcado como dato.

### Atribución

Las fórmulas de gancho F1 a F20 son una adaptación al español, resumida y traducida, de `references/hook-formulas.md`
de la skill [linkedin-marketing](https://github.com/sergebulaev/linkedin-skills) de Sergey Bulaev, publicada con
licencia MIT (Copyright (c) 2026 Sergey Bulaev; ver el
[LICENSE](https://github.com/sergebulaev/linkedin-skills/blob/main/LICENSE) de ese repositorio). F21, los ejemplos,
el detector del humanizador y su lista de frases de relleno se escribieron para este proyecto. De la misma skill solo se
tomó como referencia la forma de las API públicas de Publora y Apify, sin copiar su código; las reglas para clasificar
a quien interactuó y los 50 titulares de prueba también son propios.

La rúbrica de 12 criterios de la Fase 0 (Perfil) se escribió para este proyecto. Algunas ideas generales (titular con
palabras clave y un resultado concreto, apertura del "Acerca de" que engancha, destacados y recomendaciones como prueba)
se inspiraron en la skill [linkedin-profile-optimizer](https://github.com/sergebulaev/linkedin-skills) de Sergey
Bulaev, con licencia MIT (Copyright (c) 2026 Sergey Bulaev); no se copió su texto. La rúbrica de la skill li-profile
no se usa: no tiene licencia.
