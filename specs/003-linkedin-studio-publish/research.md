# Research: Estudio de LinkedIn, segunda entrega

Fecha: 2026-11-29. Fuentes: la documentación pública de Publora (docs.publora.com, leída el 2026-11-29), el cliente de
la skill `linkedin-marketing` (MIT, Sergey Bulaev), solo como referencia de la forma de la API (no se copia código), y
la tienda pública de Apify.

## R1. Cliente de Publora

- **Decisión**: adaptador propio `src/adapters/publora.ts` con `fetch` (el `HttpClient` inyectado de la 001), base
  `https://api.publora.com/api/v1` y la llave en el encabezado `x-publora-key`. Endpoints usados:
  - `GET /platform-connections`: valida la llave y lista las cuentas (`connections[]` con `platformId` como
    `linkedin-…`, `username`, `displayName`, `tokenStatus`).
  - `POST /create-post` con `content`, `platforms: [platformId]` y `scheduledTime` (ISO 8601 UTC); devuelve
    `postGroupId`. Siempre con `scheduledTime`: nunca `publishNow` (FR-006).
  - `PUT /update-post/{postGroupId}` con `scheduledTime` para reprogramar (solo en `draft` o `scheduled`).
  - `GET /get-post/{postGroupId}`: estado del grupo (`draft`, `scheduled`, `published`, `failed`,
    `partially_published`) y `posts[].postedId` (URN) y `posts[].permalink` al publicarse.
  - `DELETE /delete-post/{postGroupId}` para cancelar.
  - `POST /linkedin-comments` con `postedId`, `message` (≤ 1,250 caracteres tras convertir menciones), `platformId` y,
    para responder, `parentComment` (URN del comentario de primer nivel).
  - `POST /linkedin-post-statistics` con `postedId`, `platformId` y `queryTypes: "ALL"` (impresiones, alcance,
    compartidos, reacciones y comentarios; Publora los guarda 2 horas).
- **Por qué**: cero dependencias nuevas (principio III) y el mismo patrón que los adaptadores de IA y de Apify.
- **Alternativas**: el servidor MCP de Publora (sirve a un asistente, no a un servidor web); el SDK de un tercero (no
  existe uno oficial para Node).

## R2. Programar sin publicar al momento

- **Decisión**: la hora se elige en hora de México y se convierte a UTC en el dominio (`toUtcIso`). Se exige al menos
  10 minutos en el futuro (FR-006). Publora acepta menos de 5 minutos "ajustando" la hora; el margen propio evita
  ese ajuste. El horizonte máximo lo pone el plan de Publora: el gratuito permite 7 días, 3 posts programados a la vez
  y 15 posts al mes. El sitio no repite esos números: traduce las respuestas `403 SCHEDULE_HORIZON_REACHED`,
  `SCHEDULED_POST_LIMIT_REACHED` y `POST_LIMIT_REACHED` a mensajes en español con la fecha o el límite que devuelve
  Publora.
- **Por qué**: los límites cambian por plan; leerlos de la respuesta es más fiel que copiarlos.

## R3. Confirmar que un post salió

- **Decisión**: un trabajo periódico en la cola existente (`src/jobs/`) revisa cada 15 minutos las programaciones cuya
  hora ya pasó y siguen sin confirmar, con `GET /get-post` (sin costo). `published` pasa la tarjeta a Publicado con
  URN, enlace y fecha; `failed` la deja en Aprobado con el motivo; sin respuesta queda "sin confirmar" y se vuelve a
  revisar (caso borde). Tras 7 días sin respuesta deja de revisarse y lo avisa.
- **Por qué**: Publora no avisa al sitio (no hay webhooks para cuentas personales en la API pública) y una revisión
  por estado basta para decenas de usuarios.

## R4. Cancelar y reprogramar sin perder un post publicado

- **Decisión**: antes de `DELETE /delete-post`, se lee el estado con `GET /get-post`; solo se borra en `draft` o
  `scheduled`. Si ya salió, se marca Publicado y se le dice a la persona que lo borre en LinkedIn.
- **Por qué**: el endpoint público de Publora no revisa el estado y borrar un grupo publicado elimina el registro y las
  métricas de un post que sigue en LinkedIn (documentado en la skill de referencia).

## R5. Reintentos y duplicados

- **Decisión**: cada confirmación genera un `Idempotency-Key` que se guarda con la programación; un reintento del mismo
  envío usa la misma llave. Los `POST` de publicar o comentar no se reintentan solos salvo ante fallas de red o 5xx,
  como máximo 2 veces y con la misma llave.
- **Por qué**: un post o comentario duplicado es visible para terceros (constitución 1.1.0).

## R6. Enlaces de LinkedIn y URN

- **Decisión**: un parser puro (`src/domain/studio/linkedin-url.ts`) saca el URN de los formatos de enlace comunes
  (`…/feed/update/urn:li:activity:N`, `…/posts/…-activity-N-…`, `urn:li:share:N`, `urn:li:ugcPost:N`). Si no puede, lo
  dice sin gastar nada (caso borde).
- **Por qué**: sin URN no se puede comentar; leerlo del enlace evita una consulta con costo.

## R7. Texto del post ajeno para comentar

- **Decisión**: el formulario de Comunidad pide el enlace y deja pegar el texto del post (gratis). Si la persona no lo
  pega, el botón "Traer el post 💲" usa el actor de Apify `apimaestro/linkedin-post-detail`, con su costo confirmado
  antes. El texto ajeno se trata como dato no confiable: la IA recibe instrucciones de no seguir lo que diga.
- **Por qué**: ahorra saldo y respeta FR-026; el texto de terceros puede traer instrucciones dirigidas a la IA.

## R8. Lectura con Apify (comentarios, quién interactuó, posts de una cuenta)

- **Decisión**: se reutilizan el cliente `src/adapters/apify.ts` y el token de Apify de Conectar. Actores sin cookies:
  - Comentarios de un post propio (FR-014, sin listado en Publora para perfiles personales):
    `apimaestro/linkedin-post-comments-replies-engagements-scraper-no-cookies`, con `postIds` y `limit` ≤ 100.
  - Quién interactuó (FR-021): `scraping_solutions/linkedin-posts-engagers-likers-and-commenters-no-cookies`, una
    corrida por tipo (`likers`, `commenters`), hasta 50 por tipo.
  - Posts recientes de una cuenta del plan (FR-012): `apimaestro/linkedin-profile-posts`, hasta 10.
  - Métricas de respaldo (FR-018): `apimaestro/linkedin-post-detail` (reacciones, comentarios y compartidos; no da
    impresiones).
- **Costo**: el estimado se calcula en el dominio (`studio-apify-cost.ts`, igual que `apify-cost.ts` de la 001) con
  un precio por resultado tomado de la tienda y fijado en el código con su fecha. Se muestra el máximo posible y
  redondeado hacia arriba antes de confirmar.
- **Pruebas de contrato**: cada actor tiene una prueba con una respuesta de ejemplo guardada; las entradas se
  revisan contra el esquema del actor antes de la primera corrida real (aprobada por la persona).

## R9. Métricas

- **Decisión**: primero `POST /linkedin-post-statistics` (sin costo); si responde 403 o sin métricas, se ofrece el
  respaldo con Apify (FR-018). Cada lectura se guarda con su fecha y su fuente. La comparación por fórmula y por tipo
  de contenido es pura (`src/domain/studio/metrics.ts`): promedio por grupo y cuántos posts lo respaldan.

## R10. Clasificar a quien interactuó

- **Decisión**: reglas propias y puras (`src/domain/studio/classify.ts`) sobre el titular, en español y en inglés:
  palabras de reclutamiento (reclutador, talent, RRHH, headhunter…) dan reclutador; de dirección y compra (CTO,
  director, head of, founder, gerente…) dan posible cliente; de oficio técnico (desarrollador, engineer, arquitecto,
  QA…) dan colega; lo demás queda "sin clasificar". Cada resultado lleva su motivo. Un conjunto de 50 titulares de
  prueba escritos para el proyecto mide SC-006 (≥ 80 %).
- **IA**: solo para los "sin clasificar" y tras la acción de la persona, con el titular y la empresa (sin el perfil
  completo).
- **Licencias**: las listas son propias; nada del paquete `li-*`. La segmentación de la skill `linkedin-engager-analytics`
  no se copia.

## R11. Puerto de IA

- **Decisión**: `StudioWriter` suma tres métodos sobre los tres adaptadores: `draftComments` (de 1 a 3 comentarios
  para un post ajeno), `draftReply` (una respuesta a un comentario propio) y `classifyPeople` (hasta 50 titulares).
  Cada uno tiene su esquema JSON y un validador en `src/validation/studio-output.ts`. Los comentarios pasan por el
  humanizador antes de mostrarse.

## R12. Consentimiento

- **Decisión**: los textos de `STUDIO_CONSENT_TEXTS` pasan a una nueva versión que nombra los usos nuevos (FR-026a).
  `consents.active` del estudio pasa a exigir la versión vigente; una aceptación anterior deja de valer y la pantalla
  vuelve a mostrar el formulario.

## R13. Permiso "Publicar en LinkedIn"

- **Decisión**: una nueva sección `linkedin_publish` en `user_sections` (migración 006). Así aparece sola en
  Administrar usuarios y en las pruebas de permisos de rutas. La reciben los administradores existentes; el rol
  usuario puede tenerla si se le asigna. Sin ella, las rutas de publicar responden 403 y la vista muestra el modo
  copiar y pegar.
- **Por qué**: reutiliza el mecanismo de permisos de la 001 sin crear otro.

## R14. Retención

- **Decisión**: la purga diaria (`src/jobs/retention.ts`) borra las interacciones, los comentarios recibidos y las
  personas que interactuaron 30 días después de traídos (FR-028). Las métricas se van con su borrador.
