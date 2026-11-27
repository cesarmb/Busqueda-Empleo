# Implementation Plan: Portal web de búsqueda de empleo multiportal

**Branch**: `001-job-search-portal` | **Date**: 2026-11-26 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-job-search-portal/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

Sitio web privado, publicado en internet para decenas de invitados, que reproduce el proceso de la skill
job-search-mx: buscar vacantes en seis portales (OCC, Hireline, Indeed, Michael Page, Computrabajo y
LinkedIn), deduplicarlas, clasificar el inglés, rankearlas opcionalmente contra el CV del usuario y
exportarlas a Excel o a Google Sheets. El ranking usa la llave de API que cada usuario conecta de Claude,
ChatGPT o Gemini. Tiene inicio de sesión con Google restringido a correos dados de
alta, dos roles con permisos por sección, conexiones personales por usuario, búsquedas en segundo plano
con historial de 30 días y un panel de salud por portal.

Enfoque técnico (ver [research.md](./research.md)): un único proceso de Node.js en TypeScript estricto,
servidor HTTP nativo sin frameworks, HTML generado en el servidor más un poco de TypeScript en el
navegador, SQLite integrado en Node para persistencia, una cola de búsquedas persistente en la misma base,
un adaptador por portal detrás de una interfaz común, y un adaptador por proveedor de IA detrás de otra. La lógica de negocio (filtros, deduplicación,
clasificación de inglés, ranking, permisos) es pura y se desarrolla con TDD; la E/S (portales, Google,
Apify, Claude) vive en adaptadores delgados que se prueban con respuestas grabadas.

## Technical Context

**Language/Version**: TypeScript 5.x en modo `strict` (más `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes`), ejecutado sobre Node.js LTS (24.x o superior) con módulos ES nativos.

**Primary Dependencies**: tres de producción, justificadas en research.md: `jose` (verificar los ID
token de Google con sus llaves públicas), `node-html-parser` (leer el HTML de OCC, Hireline y
Computrabajo) y `@anthropic-ai/sdk` (ranking cuando el usuario elige Claude, modelo `claude-opus-5-5`).
ChatGPT y Gemini se llaman con `fetch` nativo. Excepción condicionada: `playwright-core` con Chromium del
sistema, solo para OCC y solo si su página exige JavaScript (Complexity Tracking). Todo lo demás es nativo: `node:http`, `fetch`, `node:crypto`, `node:sqlite`, `node:zlib`,
`node:test`. Desarrollo: `typescript` y `@biomejs/biome` (linter y formato).

**Storage**: SQLite mediante `node:sqlite` en un archivo local con WAL; tokens de conexiones cifrados con
AES-256-GCM; CV guardado cifrado en la misma base.

**Testing**: `node:test` con `node --test`, cobertura nativa (`--experimental-test-coverage` con umbrales
de 90 % en `src/domain`), respuestas de portales grabadas como fixtures, servidor HTTP real en pruebas de
integración.

**Target Platform**: contenedor Linux en un servidor pequeño (VPS o servicio de contenedores), detrás de
un proxy inverso con HTTPS automático (Caddy); navegadores de escritorio actuales.

**Project Type**: aplicación web monolítica (servidor que entrega HTML + API JSON para la parte dinámica).

**Performance Goals**: primeros resultados en < 1 min y búsqueda completa en < 3 min en el 95 % de los
casos (SC-002); páginas del sitio en < 500 ms en el servidor.

**Constraints**: sin frameworks pesados (constitución III); sin saltarse bloqueos ni captchas; máximo 2
búsquedas en curso por usuario; pausas de 500–700 ms y reintento tras 3 s ante HTTP 429 en portales;
confirmación de costo antes de pedir más de 300 vacantes a Apify; ningún dato personal en registros.

**Scale/Scope**: decenas de usuarios, decenas de búsquedas al día, cientos de vacantes por búsqueda;
7 pantallas (inicio de sesión, Home, Buscar —que incluye CV, consentimiento e historial—, Portales,
Conectar, Administrar portales, Administrar usuarios); 6 adaptadores de portal y 3 de IA.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. TDD obligatorio | Cada tarea empieza con su prueba en rojo; red, reloj, azar y servicios externos se inyectan (`Clock`, `HttpClient`, `IdGenerator`, adaptadores); fixtures grabadas para portales; suite completa como puerta. | Pasa |
| II. TypeScript estricto | `strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`; `any` prohibido por Biome; todo dato externo (HTML, JSON-LD, respuestas de Apify, Google y Claude, formularios) pasa por validadores escritos a mano en la frontera (`src/validation`). | Pasa |
| III. Cero frameworks pesados | `node:http` con un enrutador propio de ~100 líneas; HTML con plantillas literales y escape obligatorio; sin React, Express, Nest ni ORM; SQL directo con `node:sqlite`; XLSX escrito con `node:zlib`; Sheets, Apify, ChatGPT y Gemini por REST con `fetch`. Tres dependencias de producción, cada una con ficha de qué resuelve, por qué no basta lo nativo, tamaño y dependencias transitivas (R4: `jose`, 0 transitivas; R8: `node-html-parser`, 9; R10: `@anthropic-ai/sdk`, 7). | Pasa |
| IV. Código limpio | `src/domain` puro y sin E/S; adaptadores delgados en `src/adapters`; Biome sin advertencias; funciones pequeñas. | Pasa |
| V. Simplicidad primero | Un proceso, una base SQLite, una cola en la misma base, sin colas externas ni cachés; ninguna abstracción con un solo uso salvo los puertos que exigen las pruebas. | Pasa |
| Restricciones técnicas | Node LTS, ES modules sin empaquetador, `node:test`, cobertura ≥ 90 % en dominio, secretos en variables de entorno, versiones exactas con `package-lock.json`. | Pasa |

Una excepción justificada, aprobada por el usuario: navegador sin interfaz solo para OCC si su página exige
JavaScript (ver Complexity Tracking y research R8).

**Re-check post-diseño (Fase 1)**: el modelo de datos, los contratos y el quickstart no agregan
dependencias, capas ni procesos nuevos. El cambio a llaves de IA propias por usuario agrega dos adaptadores
detrás del mismo puerto `RankingProvider` (tres usos reales, justifica la interfaz según el principio V) y
ninguna dependencia nueva. Sigue pasando.

## Project Structure

### Documentation (this feature)

```text
specs/001-job-search-portal/
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones técnicas
├── data-model.md        # Fase 1: entidades, tablas, estados
├── quickstart.md        # Fase 1: guía de validación de punta a punta
├── contracts/
│   ├── http-routes.md       # Rutas del sitio, permisos y formatos
│   ├── portal-adapter.md    # Interfaz común de los adaptadores de portal
│   ├── external-services.md # Google, Apify y Claude: qué se llama y con qué permisos
│   └── export-formats.md    # Columnas, Excel y Google Sheets
├── checklists/
│   └── requirements.md
└── tasks.md             # Fase 2 (/speckit-tasks, no lo crea este comando)
```

### Source Code (repository root)

```text
src/
├── domain/                 # Lógica pura, sin E/S (cobertura ≥ 90 %)
│   ├── vacancy.ts          # Tipo Vacante, normalización de puesto y empresa
│   ├── dedupe.ts           # Deduplicación entre portales (FR-015)
│   ├── english-level.ts    # Clasificación de la columna Idioma (FR-014)
│   ├── filters.ts          # Filtros, ventana de tiempo, regla geográfica (FR-009, FR-010)
│   ├── dates.ts            # Fechas exactas y aproximadas (FR-013)
│   ├── ranking.ts          # Armado del prompt, validación de la respuesta, orden (FR-017*)
│   ├── permissions.ts      # Rol → máximo de secciones, recorte por persona (FR-032*)
│   ├── users.ts            # Reglas de alta, baja, reactivación, último administrador
│   ├── search-job.ts       # Estados de la búsqueda y transiciones (FR-016*)
│   └── portal-health.ts    # Conteos y regla "con fallas" (FR-030*)
├── validation/             # Validadores de frontera escritos a mano
├── adapters/
│   ├── portals/            # occ.ts, occ-browser.ts (solo si OCC exige JavaScript), hireline.ts, indeed.ts, michael-page.ts, computrabajo.ts, linkedin.ts
│   ├── google/             # oidc.ts (inicio de sesión), sheets.ts (exportación)
│   ├── apify.ts            # Cliente de actores (LinkedIn e Indeed)
│   ├── ai/                 # Proveedores de ranking con la llave del usuario: claude.ts, openai.ts, gemini.ts
│   ├── http-client.ts      # fetch con pausas, reintentos y límite de tiempo
│   └── crypto.ts           # Cifrado AES-256-GCM de tokens y CV
├── storage/
│   ├── db.ts               # Conexión node:sqlite y migraciones
│   ├── migrations/         # 001_init.sql, ...
│   └── repositories/       # users, sessions, portals, connections, searches, results, audit, health
├── jobs/
│   ├── queue.ts            # Tomar búsquedas pendientes, reanudar tras reinicio
│   └── run-search.ts       # Orquestar portales → dedupe → ranking → guardar
├── export/
│   ├── xlsx.ts             # Escritor XLSX mínimo con node:zlib
│   └── sheets-export.ts    # Exportación a una hoja nueva
├── web/
│   ├── server.ts           # node:http, cabeceras de seguridad
│   ├── router.ts           # Enrutador propio con permisos por ruta
│   ├── session.ts          # Cookies, CSRF, expiración por inactividad
│   ├── handlers/           # auth, home, search, portals, connect, admin-portals, admin-users, cv
│   └── views/              # Plantillas HTML con escape obligatorio
├── client/                 # TypeScript del navegador (se compila a public/js)
│   ├── search-progress.ts  # Avance de búsquedas en curso
│   └── portal-toggles.ts   # Casillas de portales
└── main.ts                 # Arranque: configuración, base, cola, servidor

public/                     # CSS y JS compilado del cliente
tests/
├── unit/                   # Dominio y validadores (espejo de src/domain y src/validation)
├── contract/               # Cada adaptador de portal y servicio contra sus fixtures
├── integration/            # Servidor HTTP real + SQLite en memoria + adaptadores falsos
└── fixtures/               # HTML, JSON-LD y respuestas grabadas (sin datos personales)
```

El árbol muestra las carpetas y los archivos principales; la lista exacta de archivos, incluidos los
repositorios, vistas, modelos de cliente y tareas programadas, está en [tasks.md](./tasks.md).

**Structure Decision**: proyecto único (monolito) porque es un solo proceso con decenas de usuarios y la
constitución pide simplicidad. Frontend y backend comparten tipos en `src/domain`; el código del navegador
vive en `src/client` y se compila con `tsc` a `public/js`, sin empaquetador.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Navegador automatizado sin interfaz (`playwright-core` + Chromium del sistema) solo para OCC; choca con "cero frameworks pesados" (III) por su peso (~13 MB más el binario de Chromium) | OCC es de los portales con más vacantes de Java en México y la skill lo leía con navegador; si su página no trae las vacantes sin JavaScript, no hay otra forma de leerlo. El usuario aprobó la excepción solo para OCC (Clarifications, FR-024a). | Dejar OCC "no disponible" pierde una fuente principal; `puppeteer-core` tiene 21 dependencias transitivas contra 0; `playwright` completo descarga navegadores por su cuenta. La excepción se activa solo si la prueba T048 confirma que hace falta, queda aislada en `src/adapters/portals/occ-browser.ts` y una prueba impide que otro módulo la importe. |
