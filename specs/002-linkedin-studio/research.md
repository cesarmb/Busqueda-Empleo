# Research: Estudio de LinkedIn (primera entrega)

Decisiones técnicas de la funcionalidad 002. Cada una indica qué se eligió, por qué y qué se descartó. No quedan
puntos "NEEDS CLARIFICATION": las dudas de producto se resolvieron en `/speckit-clarify` (spec, sesión 2026-11-29).

## R1. Sección y permiso nuevos

- **Decisión**: agregar `linkedin` a `Section` (al final de las secciones de usuario, antes de las de administración)
  y al máximo de ambos roles. La tabla `user_sections` tiene un `CHECK` con la lista de secciones, que SQLite no deja
  modificar: la migración 005 reconstruye la tabla (crear nueva, copiar, borrar, renombrar) dentro de una transacción y
  asigna `linkedin` a los administradores activos (FR-001a). Las cuentas nuevas la reciben por `defaultSections`.
- **Por qué**: reutiliza el mecanismo de permisos probado en la 001; la reconstrucción es la forma documentada de
  cambiar un `CHECK` en SQLite.
- **Descartado**: quitar el `CHECK` (pierde una defensa de integridad); una tabla de permisos aparte para el estudio
  (duplica lógica).

## R2. Llamadas a la IA para texto (borrador y entrevista)

- **Decisión**: nuevo puerto de dominio `StudioWriter` con dos operaciones, `draftPost` y `nextQuestion`, que reciben
  la llave, el pedido y una señal de cancelación y devuelven un resultado tipado (`ok` o un error de la misma familia
  que el ranking: `invalid_key`, `no_credit`, `unavailable`, `refused`, `invalid_output`, `model_unavailable`). Lo
  implementan los tres adaptadores existentes (`claude.ts`, `openai.ts`, `gemini.ts`) reutilizando su cliente, su mapeo
  de errores, el detalle técnico para el registro y el límite por llamada de 4 min 40 s (`CALL_TIMEOUT_MS`). La salida
  se pide como JSON con esquema y se valida en la frontera (`src/validation/studio-output.ts`).
- **Por qué**: el puerto tiene tres implementaciones reales y dos usos (constitución V); los adaptadores ya resuelven
  llaves, errores y tiempos. Sin dependencias nuevas.
- **Descartado**: llamar a los proveedores desde los manejadores HTTP (mezcla E/S y lógica, viola IV); un cliente
  genérico de "chat" (más amplio de lo que pide la entrega).

## R3. Consentimiento propio del estudio (FR-015a, FR-015b)

- **Decisión**: agregar la columna `purpose` (`'ranking'` por defecto, o `'studio'`) a `cv_consents` con
  `ALTER TABLE ... ADD COLUMN ... DEFAULT 'ranking'` (sin reconstrucción). `ConsentsRepo` recibe el propósito en
  `grant`, `revoke` y `active`. Textos nuevos por proveedor en `studio-consent-texts.ts`, con su versión.
- **Por qué**: mismo registro auditable (versión y fecha) y misma pantalla; los consentimientos del ranking existentes
  quedan intactos.
- **Descartado**: tabla aparte (duplica repositorio y pruebas).

## R4. Humanizador bilingüe propio (FR-020 a FR-025a)

- **Decisión**: módulo puro `src/shared/humanizer/` con cinco calificadores de 0 a 100 y criterios propios:
  - **Burstiness**: coeficiente de variación del largo de las frases (en palabras). Bajo cuando todas miden parecido.
  - **Specificity**: marcas concretas por cada 100 palabras: números y porcentajes, cantidades con unidad, fechas,
    nombres propios (palabras capitalizadas que no empiezan frase) y siglas.
  - **Slop density**: coincidencias del léxico de clichés del idioma por cada 100 palabras.
  - **Fingerprint**: marcas tipográficas por cada 1,000 caracteres: raya larga (—) y raya media usada como separador,
    caracteres invisibles de formato (U+200B–U+200D, U+2060, U+FEFF, U+00AD) y otros signos raros. Las comillas
    angulares « » no cuentan en español porque son normativas.
  - **Voice**: naturalidad: primera persona, preguntas directas, frases cortas sueltas y, en inglés, contracciones;
    en español se usan primera persona y marcadores coloquiales en lugar de contracciones.
  - **Total**: promedio ponderado (Slop 30 %, Specificity 20 %, Voice 20 %, Burstiness 15 %, Fingerprint 15 %);
    aprobación directa con total ≥ 70 y ningún indicador < 55 (FR-025).
- Se ejecuta **en el navegador** (cada pulsación, sin red) y **en el servidor** (al aprobar: el servidor es la
  autoridad). Para compartir el código sin empaquetador, `src/shared/` entra en las dos configuraciones de TypeScript
  y su salida se sirve en `public/js/shared/`.
- **Idioma**: proporción de palabras funcionales frecuentes de cada idioma (artículos, preposiciones, pronombres); si
  ambos superan un umbral, se marca "mixto" y gana el mayor (caso borde de la spec).
- **Calibración**: un corpus de 20 textos en `tests/fixtures/humanizer/` (10 en español y 10 en inglés; mitad escritos
  por personas y mitad generados por IA sin editar) es la prueba de aceptación de SC-002. Los textos humanos los aporta
  la persona usuaria (sus posts publicados) o salen de fuentes con licencia que permita su uso; los generados se
  producen una vez y se guardan.
- **Por qué**: la constitución 1.1.0 prohíbe copiar el paquete `li-*` (sin licencia); la lógica pura y determinista se
  prueba primero sin fakes (I) y sin costo (FR-021).
- **Descartado**: llamar a la IA para calificar (cuesta, es lenta y no es determinista); portar `detect.py`.

## R5. Léxicos de clichés

- **Decisión**: `src/shared/humanizer/lexicon-es.ts` y `lexicon-en.ts`, escritos con criterio propio. Cada entrada:
  patrón (texto o expresión regular), motivo y sugerencia. Ejemplos en español: "en el mundo actual", "sin lugar a
  dudas", "es crucial", "en este sentido", "cabe destacar", "un viaje", "potenciar", "sinergia". En inglés: "in
  today's fast-paced world", "delve", "game-changer", "unlock", "leverage", "it's important to note".
- **Por qué**: datos separados del código (IV); la persona puede revisarlos; cumplen la regla de terceros.

## R6. Fórmulas de gancho (FR-013)

- **Decisión**: 21 fórmulas en `src/domain/studio/hook-formulas.ts`: las 20 de `linkedin-marketing`
  (`references/hook-formulas.md`, F1–F20, licencia MIT) adaptadas con atribución en el encabezado del archivo y en el
  README, más una propia (F21, "Evidencia de proyecto": un resultado medible de algo que construiste, con la cifra en la
  primera línea). Los ejemplos en español y en inglés se escriben para este proyecto.
- **Por qué**: cumple el número pedido sin copiar `hooks.json` del paquete `li-*`.

## R7. Almacenamiento y cifrado

- **Decisión**: migración 005 con tablas `studio_voices`, `studio_stories`, `studio_weeks` y `studio_drafts`. El
  contenido personal (voz, historias, días del plan, cuentas, texto e idea del borrador, motivo de excepción) va en
  columnas cifradas con el `Cipher` AES-256-GCM existente; en claro solo lo necesario para consultar y purgar
  (`user_id`, `week_start`, `status`, `approved_at`, fechas). Las cuatro tablas se agregan a `PERSONAL_TABLES` para la
  eliminación definitiva (FR-027).
- **Por qué**: igual que el CV; sin dependencias.

## R8. Importar y exportar `voice.md` y `plan.md` (FR-006, FR-011)

- **Decisión**: funciones puras de ida y vuelta en `src/domain/studio/markdown/`. `voice.md`: secciones `##` con
  viñetas `- **Campo:** valor`. `plan.md`: encabezado `WEEK OF …`, una línea por día (`TUE 8:15am PILAR #N Fórmula -
  tema`) y el bloque `ENGAGE` con los tres grupos. Lo no reconocido se informa sin fallar (caso borde). La prueba de
  ida y vuelta mide SC-005.
- **Por qué**: interoperar con las skills de Claude Code de la persona; leer un formato no copia contenido.

## R9. Interfaz

- **Decisión**: una ruta `GET /linkedin` que entrega la pantalla completa renderizada en el servidor (las 5 fases, la
  fase activa por `?phase=` y el tablero), con formularios que funcionan sin JavaScript. Mejoras en el navegador, con el
  patrón ya probado de módulos `src/client/*-model.ts` (puro) + envoltura con DOM inyectado:
  - **Calificación en vivo**: `textarea` con una capa de resaltado detrás (mismo tipo de letra y medidas) que pinta las
    marcas; se recalcula al escribir con un retraso de 150 ms.
  - **Tablero**: tarjetas como enlaces; el estado lo decide el servidor (sin arrastrar en esta entrega).
- **Por qué**: sin frameworks (III), accesible y consistente con el sitio.
- **Descartado**: `contenteditable` (difícil de hacer accesible y de probar); arrastrar y soltar (no lo pide la spec).

## R10. Vista previa de LinkedIn (FR-018)

- **Decisión**: función pura que corta el texto a 3 líneas o 210 caracteres (lo que llegue primero, respetando palabras)
  y cuenta caracteres frente a 3,000.

## R11. Datos inventados (FR-016)

- **Decisión**: además de la instrucción a la IA, una verificación determinista después de generar: números,
  porcentajes, cantidades de dinero y nombres propios del borrador que no aparecen en la idea, la voz ni las historias
  se marcan como "dato sin respaldo" en el Centro de calidad. La persona los corrige o confirma.
- **Por qué**: una regla verificable con pruebas, no una promesa del modelo.

## R12. Purga (FR-027a)

- **Decisión**: `purgeExpired` borra semanas y borradores no aprobados cuyo fin de semana tiene más de 90 días; los
  aprobados se conservan. Corre en la purga diaria existente y suma sus conteos al registro `retention.purged`.

## R13. Acciones con costo o hacia afuera (constitución 1.1.0)

- **Decisión**: solo dos acciones gastan saldo: "Generar" (borrador) y "Siguiente pregunta" (entrevista). Ambas son
  `POST` con CSRF; cualquier `GET`, la calificación y el guardado no llaman a la IA. Las pruebas usan un `StudioWriter`
  falso que cuenta llamadas y verifican: sin el `POST`, cero llamadas; sin consentimiento del estudio, cero llamadas.
  No hay acción de publicar en esta entrega (SC-004).
