// Registro técnico en JSON (research R14). Nunca debe contener correos, llaves, tokens ni CV (FR-027).

export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFields = Readonly<Record<string, unknown>>;

export interface Logger {
  debug(event: string, fields?: LogFields): void;
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

const SENSITIVE_KEY =
  /(api[-_]?key|token|secret|password|passwd|authorization|cookie|^cv$|cv[-_]?text|credential|code[-_]?verifier)/i;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const API_KEY = /\b(sk-[A-Za-z0-9_-]{10,}|AIza[0-9A-Za-z_-]{20,}|apify_api_[A-Za-z0-9]{10,})\b/g;
/** Tokens de Google: de actualización (1//…) y de acceso (ya29.…). */
const GOOGLE_TOKEN = /(?:\b1\/\/|\bya29\.)[A-Za-z0-9_-]{10,}/g;

function redactValue(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replace(API_KEY, "[llave]").replace(GOOGLE_TOKEN, "[token]").replace(EMAIL, "[correo]");
  }
  if (Array.isArray(value)) return value.map(redactValue);
  if (typeof value === "object" && value !== null) {
    return redact(value as Record<string, unknown>);
  }
  return value;
}

export function redact<T extends Record<string, unknown>>(fields: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    out[key] = SENSITIVE_KEY.test(key) ? "[oculto]" : redactValue(value);
  }
  return out as T;
}

export function createLogger(
  write: (line: string) => void = (line) => console.log(line),
  now: () => Date = () => new Date(),
): Logger {
  function log(level: LogLevel, event: string, fields: LogFields = {}): void {
    write(JSON.stringify({ time: now().toISOString(), level, event, ...redact({ ...fields }) }));
  }
  return {
    debug: (e, f) => log("debug", e, f),
    info: (e, f) => log("info", e, f),
    warn: (e, f) => log("warn", e, f),
    error: (e, f) => log("error", e, f),
  };
}
