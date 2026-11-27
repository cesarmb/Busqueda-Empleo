export interface Config {
  readonly publicBaseUrl: URL;
  readonly googleClientId: string;
  readonly googleClientSecret: string;
  readonly dataEncryptionKey: Buffer;
  readonly seedAdminEmail: string;
  readonly databasePath: string;
  readonly openaiRankingModel: string;
  readonly geminiRankingModel: string;
  /** false solo cuando la URL pública es http://localhost (desarrollo). */
  readonly isProduction: boolean;
}

const REQUIRED = [
  "PUBLIC_BASE_URL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "DATA_ENCRYPTION_KEY",
  "SEED_ADMIN_EMAIL",
  "DATABASE_PATH",
  "OPENAI_RANKING_MODEL",
  "GEMINI_RANKING_MODEL",
] as const;

type RequiredName = (typeof REQUIRED)[number];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function loadConfig(env: Readonly<Record<string, string | undefined>>): Config {
  const values = {} as Record<RequiredName, string>;
  for (const name of REQUIRED) {
    const value = env[name]?.trim();
    if (value === undefined || value === "") {
      throw new Error(`Falta la variable de entorno ${name}`);
    }
    values[name] = value;
  }

  let publicBaseUrl: URL;
  try {
    publicBaseUrl = new URL(values.PUBLIC_BASE_URL);
  } catch {
    throw new Error("PUBLIC_BASE_URL no es una URL válida");
  }

  const key = Buffer.from(values.DATA_ENCRYPTION_KEY, "base64");
  if (key.length !== 32) {
    throw new Error("DATA_ENCRYPTION_KEY debe ser de 32 bytes en base64");
  }

  const seedAdminEmail = values.SEED_ADMIN_EMAIL.toLowerCase();
  if (!EMAIL.test(seedAdminEmail)) {
    throw new Error("SEED_ADMIN_EMAIL no es un correo válido");
  }

  const isLocal = publicBaseUrl.protocol === "http:" && publicBaseUrl.hostname === "localhost";

  return {
    publicBaseUrl,
    googleClientId: values.GOOGLE_CLIENT_ID,
    googleClientSecret: values.GOOGLE_CLIENT_SECRET,
    dataEncryptionKey: key,
    seedAdminEmail,
    databasePath: values.DATABASE_PATH,
    openaiRankingModel: values.OPENAI_RANKING_MODEL,
    geminiRankingModel: values.GEMINI_RANKING_MODEL,
    isProduction: !isLocal,
  };
}
