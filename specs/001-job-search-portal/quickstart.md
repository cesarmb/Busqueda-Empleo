# Quickstart: validar el portal de búsqueda de empleo

Guía para comprobar de punta a punta que la funcionalidad cumple el spec. Los detalles de datos y
contratos están en [data-model.md](./data-model.md) y [contracts/](./contracts/).

## Requisitos previos

- Node.js LTS (24.x o superior) y npm.
- Un proyecto de Google Cloud con una credencial OAuth de tipo "aplicación web" y dos direcciones de
  regreso: `{PUBLIC_BASE_URL}/auth/google/callback` y `{PUBLIC_BASE_URL}/connect/google/callback`.
- Una cuenta de Apify con token de API (para LinkedIn e Indeed).
- Opcional, para probar el ranking: una llave de API propia de Claude (Anthropic), ChatGPT (OpenAI) o
  Gemini (Google); se conecta desde la pantalla Conectar, no en la configuración del servidor.

## Configuración

Variables de entorno (un archivo `.env` local que nunca se versiona):

| Variable | Uso |
|---|---|
| `PUBLIC_BASE_URL` | `http://localhost:3000` en desarrollo |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Inicio de sesión y Google Sheets |
| `DATA_ENCRYPTION_KEY` | 32 bytes en base64 para AES-256-GCM |
| `SEED_ADMIN_EMAIL` | Correo de Google del primer administrador |
| `OPENAI_RANKING_MODEL`, `GEMINI_RANKING_MODEL` | Modelo usado cuando el usuario elige ChatGPT o Gemini |
| `DATABASE_PATH` | Ruta del archivo SQLite |

## Puertas de calidad (constitución)

```powershell
npm ci
```

```powershell
npm run typecheck
```

```powershell
npm run lint
```

```powershell
npm test
```

**Esperado**: tipos sin errores, linter sin advertencias, suite en verde y cobertura de `src/domain`
≥ 90 %.

## Arranque local

```powershell
npm run dev
```

**Esperado**: el servidor queda en `http://localhost:3000`, aplica las migraciones, siembra los seis
portales activos y el administrador de `SEED_ADMIN_EMAIL`.

## Escenarios de validación

| # | Escenario | Pasos | Resultado esperado | Requisitos |
|---|---|---|---|---|
| 1 | Acceso y menú | Entrar con el correo de `SEED_ADMIN_EMAIL` | Home con bienvenida; menú con las 6 secciones más Cerrar sesión | FR-002, FR-007, FR-008 |
| 2 | Correo no invitado | Entrar con otra cuenta de Google | Mensaje genérico de acceso denegado; no se crea cuenta | FR-007 |
| 3 | Alta con permisos | Como admin, dar de alta a un usuario con solo Home y Buscar; entrar con él | Ve solo Home, Buscar y Cerrar sesión; `/portals` responde 403 | FR-031, FR-032a, FR-003 |
| 4 | Selección de portales | Marcar solo Michael Page y Computrabajo; cerrar sesión y volver | La selección se conserva | FR-022, FR-023 |
| 5 | Búsqueda en segundo plano | Buscar "java", 30 días, híbrido y remoto, CDMX; cerrar la pestaña y volver a Buscar | La búsqueda aparece en el historial terminada, con resultados de ambos portales y sin duplicados | FR-011, FR-012, FR-015, FR-016a, FR-016b |
| 6 | Portal que falla | Con el doble de pruebas o desconectando Apify, incluir LinkedIn | Resultados de los demás portales y aviso de qué portal falló | FR-016, SC-007 |
| 7 | Límite de búsquedas | Lanzar 3 búsquedas seguidas | La tercera se rechaza indicando las 2 en curso | FR-016d |
| 8 | Excel | Descargar el XLSX de la búsqueda del escenario 5 | Mismas columnas, orden y filas que la tabla | FR-018, SC-003 |
| 9 | Google Sheets | Conectar Google Sheets en Conectar y exportar | Hoja nueva con el título esperado y el enlace en pantalla; una segunda exportación crea otra hoja | FR-019, FR-020 |
| 10 | Ranking con llave propia | En Conectar, pegar una llave de Claude, ChatGPT o Gemini; subir un CV en PDF, aceptar el consentimiento de ese proveedor y buscar | Columnas Ranking, Puntaje y Por qué; orden por puntaje; la llave solo se ve con sus últimos 4 caracteres | FR-017 a FR-017e1, FR-026 |
| 11 | Ranking sin consentimiento | Subir CV con proveedor conectado pero sin aceptar el consentimiento y buscar | Resultados sin ranking; ninguna llamada al proveedor de IA | FR-017d1 |
| 11a | Llave inválida o proveedor no permitido | Pegar una llave inválida; intentar conectar un proveedor distinto a los tres | Se rechaza sin guardar nada | FR-017d, FR-026 |
| 11b | Cambio de proveedor | Conectar dos proveedores y elegir uno; buscar | El ranking usa el proveedor elegido y lo registra en la búsqueda | FR-017e1 |
| 12 | Baja lógica | Dar de baja al usuario del escenario 3 con su sesión abierta | Su siguiente clic lo lleva a `/login` y ya no puede entrar | FR-033, SC-004 |
| 13 | Último administrador | Intentar dar de baja al único admin | El sitio lo impide | FR-034 |
| 14 | Eliminación definitiva | Eliminar al usuario del escenario 3 confirmando su correo | Sin CV, historial, selección ni conexiones; no se puede reactivar; queda en auditoría | FR-033a a FR-033c |
| 15 | Panel de salud | Provocar 3 fallas seguidas de un portal | Aparece "con fallas" en Administrar portales y en Portales, sin datos personales | FR-030a a FR-030c |
| 16 | Cerrar sesión | Elegir Cerrar sesión y abrir `/search` | Redirige a `/login` | FR-005 |
| 17 | Indexación | Abrir `/robots.txt` y revisar cabeceras de `/login` | `Disallow: /` y `X-Robots-Tag: noindex` | FR-008b |
| 18 | Tiempos | Con los seis portales seleccionados y conectados, cronometrar una búsqueda de "java" de 30 días; repetir con 4 búsquedas a la vez de usuarios distintos | Primeros resultados en menos de 1 min y cada búsqueda completa en menos de 3 min; un portal lento aparece como "tiempo agotado" sin detener a los demás | SC-002, FR-016f |
| 19 | Excepción OCC | Buscar "java" solo en OCC, luego en todos los portales, revisando los registros técnicos | Los registros indican si OCC se leyó con `fetch` o con navegador; si usó navegador, nunca hay más de una página abierta y ningún otro portal abre navegador | FR-024a |

## Validación en producción (antes de abrir a invitados)

- Acceso solo por HTTPS; HTTP redirige a HTTPS (FR-008a).
- Textos de consentimiento por proveedor revisados, incluido el aviso sobre los planes gratuitos que pueden
  usar los datos para entrenar (FR-017e, research R10).
- Respaldo diario del archivo SQLite fuera del servidor y restauración probada una vez.
