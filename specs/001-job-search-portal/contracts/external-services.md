# Contract: servicios externos

Cada servicio externo se usa a través de un adaptador en `src/adapters/` con una interfaz pequeña que las
pruebas reemplazan por un doble. Ningún secreto ni dato personal aparece en registros (FR-027).

## Google: inicio de sesión (OpenID Connect)

- **Alcances**: `openid email profile`. Nada más (FR-007a).
- **Flujo**: authorization code + PKCE (S256) + `state`, ambos de un solo uso y con 10 min de vigencia.
- **Verificación del ID token** (con `jose`): firma con las llaves públicas de Google, `iss` de Google,
  `aud` = ID de cliente del sitio, `exp` vigente, `email_verified = true`.
- **Resultado**: correo en minúsculas; el dominio decide si está dado de alta y activo.
- **Configuración**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `PUBLIC_BASE_URL` (para las direcciones de
  regreso).

## Google Sheets: exportación

- **Alcance**: `https://www.googleapis.com/auth/drive.file` (solo archivos creados por el sitio).
- **Conexión**: OAuth separado desde Conectar, con `access_type=offline` para obtener token de
  actualización; se guarda cifrado en `connections`.
- **Exportar**: crear hoja con título `"{temas} - {AAAA-MM-DD HH:mm}"`, escribir encabezados y filas por
  bloques de 500, responder con la URL de la hoja (FR-019, FR-020).
- **Errores**: `invalid_grant` o 401 → conexión `expired` y mensaje "Vuelve a conectar Google Sheets"
  (FR-029).
- **Desconectar / eliminar datos**: revocar el token en Google y borrarlo.

## Apify: LinkedIn e Indeed

- **Conexión**: el usuario pega su token de API de Apify; se valida con una llamada de solo lectura a su
  cuenta antes de guardarlo cifrado.
- **LinkedIn**: actor `curious_coder/linkedin-jobs-scraper`, entrada por filtros (`keywords`, `location`,
  `datePosted` según `windowDays`, `limitPerSource`, `scrapeCompany: false`); se espera a que termine y se
  leen los resultados del dataset por páginas.
- **Indeed**: actor de Apify para Indeed (por elegir en implementación) con la misma forma de uso.
- **Costo**: antes de pedir más de 300 vacantes en total a Apify en una búsqueda, el sitio pide
  confirmación al usuario mostrando el estimado (caso límite del spec).
- **Errores**: 401 → conexión `expired`; actor fallido → portal `failed` con mensaje legible.

## Proveedores de IA: ranking contra CV (Claude, ChatGPT, Gemini)

Puerto común en el dominio:

```ts
type AiProvider = "anthropic" | "openai" | "gemini";

interface RankingRequest {
  readonly cvPdf: Uint8Array;                       // el CV en PDF, tal cual
  readonly criteria: string;                        // criterios de FR-017a
  readonly vacancies: ReadonlyArray<RankableVacancy>; // hasta 50 por llamada
}

type RankingOutcome =
  | { readonly ok: true; readonly rankings: ReadonlyArray<Ranking> }
  | { readonly ok: false; readonly error: "invalid_key" | "no_credit" | "refused" | "unavailable" | "invalid_output" };

interface RankingProvider {
  readonly id: AiProvider;
  validateKey(apiKey: string): Promise<boolean>;    // llamada barata de solo lectura
  rank(apiKey: string, request: RankingRequest, signal: AbortSignal): Promise<RankingOutcome>;
}
```

- **Llave**: la del usuario (conexión `ai_*`), nunca una del sitio. Se valida al conectar y se guarda
  cifrada.
- **Precondiciones**: CV vigente, proveedor preferido conectado y consentimiento vigente para ese
  proveedor (FR-017d, FR-017d1).
- **Entrada**: el CV en PDF dentro de la petición (nunca subido como archivo al proveedor), los criterios y
  las vacantes (id, título, empresa, modalidad, ubicación, sueldo, fecha, inglés, postulantes y descripción
  o tarjeta).
- **Por proveedor**:
  - **Claude**: SDK `@anthropic-ai/sdk`, modelo `claude-opus-5-5`, `output_config.effort: "medium"`, PDF
    como bloque `document` en base64, salida con `output_config.format`, revisión de `stop_reason`
    (incluido `refusal` → `refused`) y respaldo del servidor activado.
  - **ChatGPT (OpenAI)**: API REST con `fetch`, PDF como entrada de archivo en línea, salida con esquema
    JSON estricto y guardado de respuestas desactivado; modelo en `OPENAI_RANKING_MODEL`.
  - **Gemini (Google)**: API REST con `fetch`, PDF como dato en línea, salida JSON con esquema; modelo en
    `GEMINI_RANKING_MODEL`.
  - Los nombres exactos de campos de ChatGPT y Gemini se fijan en implementación con su documentación
    vigente y quedan cubiertos por pruebas de contrato con respuestas grabadas.
- **Mapeo de errores**: 401/403 → `invalid_key` (la conexión pasa a `expired`); falta de saldo o cuota →
  `no_credit`; rechazo del modelo → `refused`; 429/5xx/red tras reintentos → `unavailable`; respuesta que
  no pasa la validación → `invalid_output`. Cualquiera deja la búsqueda sin ranking con el motivo legible y
  la opción de recalcular.
- **Salida**: los tres deben producir este esquema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["rankings"],
  "properties": {
    "rankings": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["vacancyId", "score", "why", "source"],
        "properties": {
          "vacancyId": { "type": "string" },
          "score": { "type": "integer", "minimum": 0, "maximum": 100 },
          "why": { "type": "string" },
          "source": { "type": "string", "enum": ["description", "card"] }
        }
      }
    }
  }
}
```

- **Validación**: la respuesta se valida de nuevo en `src/validation` (ids conocidos, una entrada por
  vacante, puntaje entero en rango); si falla, `ranking_status = failed`.
- **Configuración del sitio**: solo `OPENAI_RANKING_MODEL` y `GEMINI_RANKING_MODEL`; ninguna llave de IA.
