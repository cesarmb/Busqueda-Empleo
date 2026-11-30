// Consentimiento del estudio vigente (002, FR-015a; 003, FR-026a): solo vale el de la versión actual del texto.
import type { AiProvider } from "../../domain/ranking-provider.js";
import type { ConsentsRepo } from "../../storage/repositories/consents.js";
import { STUDIO_CONSENT_TEXTS } from "../views/studio-consent-texts.js";

export function hasStudioConsent(consents: ConsentsRepo, userId: string, provider: AiProvider): boolean {
  return consents.active(userId, provider, "studio")?.textVersion === STUDIO_CONSENT_TEXTS[provider].version;
}
