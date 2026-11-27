# Contract: adaptador de portal

Cada portal del catálogo se implementa como un adaptador con la misma interfaz. El orquestador
(`src/jobs/run-search.ts`) solo conoce esta interfaz, así que agregar un portal en el futuro es escribir
un adaptador nuevo más su prueba de contrato.

## Interfaz (descripción en TypeScript)

```ts
type PortalId = "occ" | "hireline" | "indeed" | "michael_page" | "computrabajo" | "linkedin";

interface PortalQuery {
  readonly topic: string;                 // un tema por consulta (FR-009)
  readonly windowDays: 1 | 7 | 15 | 30;
  readonly modalities: ReadonlyArray<"onsite" | "hybrid" | "remote">;
  readonly location: string;
}

interface PortalContext {
  readonly http: HttpClient;              // fetch con pausas, reintentos y límite de tiempo
  readonly clock: Clock;                  // "hoy" en hora de México, inyectable
  readonly connection?: { readonly apifyToken: string };  // solo si el portal la requiere
  readonly signal: AbortSignal;           // cancelación de la búsqueda
  readonly onProgress: (found: number) => void;
}

interface RawVacancy {
  readonly title: string;
  readonly company: string;
  readonly link: string;                  // https absoluta
  readonly location: string;
  readonly modality: "Presencial" | "Híbrido" | "Remoto" | "No especifica" | "No verificado";
  readonly salary: string | null;
  readonly publishedOn: string;           // AAAA-MM-DD o "Hace ~N semanas"
  readonly publishedApprox: boolean;
  readonly description: string | null;    // null si solo se leyó la tarjeta
  readonly applicants: number | null;
}

type PortalOutcome =
  | { readonly ok: true; readonly vacancies: ReadonlyArray<RawVacancy> }
  | { readonly ok: false; readonly error: PortalError; readonly partial: ReadonlyArray<RawVacancy> };

type PortalError =
  | { readonly kind: "blocked" }          // 403, captcha o "Solo personas reales": no se reintenta
  | { readonly kind: "rate_limited" }     // 429 tras agotar reintentos
  | { readonly kind: "changed" }          // la página ya no tiene la estructura esperada
  | { readonly kind: "connection" }       // falta o caducó la conexión requerida
  | { readonly kind: "timeout" }
  | { readonly kind: "unknown"; readonly message: string };

interface PortalAdapter {
  readonly id: PortalId;
  search(query: PortalQuery, ctx: PortalContext): Promise<PortalOutcome>;
}
```

## Reglas comunes

1. **Nunca lanzar**: todo error se devuelve como `PortalOutcome` con `ok: false`; el orquestador marca el
   portal como fallido y sigue con los demás (FR-016).
2. **Sin saltarse protecciones**: ante captcha, 403 o página de verificación se devuelve `blocked` y no se
   reintenta.
3. **Ritmo**: pausa de 500–700 ms entre peticiones al mismo portal; ante 429, espera 3 s y reintenta hasta
   2 veces.
4. **Ventana de tiempo**: el adaptador filtra por `windowDays` usando la fecha de "hoy" en hora de México
   que da `clock`, no UTC.
5. **Idioma**: el adaptador entrega `description` cuando la lee; la etiqueta de inglés la calcula el
   dominio (`english-level.ts`), no el adaptador. Si no se leyó la descripción, el dominio usa
   "No verificado".
6. **Sin datos personales en errores**: `message` describe el problema del portal, nunca filtros ni datos
   del usuario.
7. **Cancelación**: el adaptador revisa `signal` entre peticiones y termina devolviendo lo que tenga.

## Prueba de contrato obligatoria (tests/contract)

Por cada adaptador, con fixtures grabadas en `tests/fixtures/<portal>/` y un `HttpClient` falso:

- Una página de resultados normal → lista de `RawVacancy` con todos los campos válidos.
- Una página sin resultados → `ok: true`, lista vacía.
- Una página con estructura cambiada → `ok: false`, `kind: "changed"`.
- Respuesta 429 repetida → `rate_limited` tras los reintentos esperados (verificados con el reloj falso).
- Respuesta 403 o captcha → `blocked` sin reintentos.
- Conexión requerida ausente (LinkedIn, Indeed) → `connection` sin hacer peticiones.
