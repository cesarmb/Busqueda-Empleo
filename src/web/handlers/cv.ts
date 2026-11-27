import { isAiProvider } from "../../domain/ranking-provider.js";
import type { AuditRepo } from "../../storage/repositories/audit.js";
import type { ConsentsRepo } from "../../storage/repositories/consents.js";
import type { CvsRepo } from "../../storage/repositories/cvs.js";
import { parseMultipart } from "../multipart.js";
import { type AppResponse, type Router, text } from "../router.js";
import { CONSENT_TEXTS } from "../views/consent-texts.js";

/** FR-017: PDF de hasta 5 MB. */
export const MAX_CV_BYTES = 5 * 1024 * 1024;
const PDF_MAGIC = "%PDF-";

const backToSearch = (): AppResponse => ({ status: 303, headers: { location: "/search" }, body: "" });

export function registerCvRoutes(
  router: Router,
  deps: { readonly cvs: CvsRepo; readonly consents: ConsentsRepo; readonly audit: AuditRepo },
): void {
  router.post("/cv", "search", (ctx) => {
    const form = parseMultipart(ctx.req.rawBody, ctx.req.headers.get("content-type") ?? "");
    const file = form?.files.get("cv");
    if (file === undefined || file.data.byteLength === 0) {
      return text(415, "Sube tu CV en formato PDF.");
    }
    if (file.data.byteLength > MAX_CV_BYTES) return text(413, "El CV no puede pasar de 5 MB.");
    if (Buffer.from(file.data.subarray(0, PDF_MAGIC.length)).toString("latin1") !== PDF_MAGIC) {
      return text(415, "El archivo no es un PDF. Sube tu CV en formato PDF.");
    }
    const fileName = file.filename.replace(/[\\/]/g, "_").slice(0, 120) || "cv.pdf";
    deps.cvs.save(ctx.session.user.id, fileName, file.data);
    return backToSearch();
  });

  router.post("/cv/delete", "search", (ctx) => {
    deps.cvs.remove(ctx.session.user.id);
    return backToSearch();
  });

  router.post("/cv/consent", "search", (ctx) => {
    const provider = ctx.req.form.get("provider") ?? "";
    if (!isAiProvider(provider)) return text(422, "Proveedor de IA no permitido.");
    const { version } = CONSENT_TEXTS[provider];
    deps.consents.grant(ctx.session.user.id, provider, version);
    deps.audit.record({
      actorUserId: ctx.session.user.id,
      action: "cv_consent_granted",
      target: ctx.session.user.id,
      details: { provider, textVersion: version },
    });
    return backToSearch();
  });

  router.post("/cv/consent/revoke", "search", (ctx) => {
    const provider = ctx.req.form.get("provider") ?? "";
    if (!isAiProvider(provider)) return text(422, "Proveedor de IA no permitido.");
    if (deps.consents.revoke(ctx.session.user.id, provider)) {
      deps.audit.record({
        actorUserId: ctx.session.user.id,
        action: "cv_consent_revoked",
        target: ctx.session.user.id,
        details: { provider },
      });
    }
    return backToSearch();
  });
}
