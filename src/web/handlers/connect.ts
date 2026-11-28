// Conectar (FR-025 a FR-029): Google Sheets por OAuth, token de Apify y llaves de IA, validados antes de guardar.
import { createPkce } from "../../adapters/google/oidc.js";
import type { RandomSource } from "../../domain/ports.js";
import { type AiProvider, isAiProvider, type RankingProvider } from "../../domain/ranking-provider.js";
import type { ConnectionsRepo, ConnectionTool } from "../../storage/repositories/connections.js";
import type { OAuthStatesRepo } from "../../storage/repositories/oauth-states.js";
import { type AppResponse, type AuthedRouteContext, type Router, redirect } from "../router.js";
import { CONNECT_MESSAGES, connectPage } from "../views/connect.js";
import { guideFor, guidePage } from "../views/guides.js";
import { htmlResponse } from "./auth.js";

export interface SheetsAuth {
  authorizationUrl(state: string, codeChallenge: string): URL;
  exchange(code: string, verifier: string): Promise<string | null>;
  revoke(token: string): Promise<void>;
}

const TOOLS: readonly ConnectionTool[] = ["google_sheets", "apify", "ai_anthropic", "ai_openai", "ai_gemini"];

function isTool(value: string): value is ConnectionTool {
  return (TOOLS as readonly string[]).includes(value);
}

export function registerConnectRoutes(
  router: Router,
  deps: {
    readonly connections: ConnectionsRepo;
    readonly states: OAuthStatesRepo;
    readonly random: RandomSource;
    readonly sheetsAuth: SheetsAuth;
    readonly apify: { validateToken(token: string): Promise<boolean> };
    readonly aiProviders: ReadonlyMap<AiProvider, RankingProvider>;
  },
): void {
  const render = (ctx: AuthedRouteContext, status: number, message?: string): AppResponse =>
    htmlResponse(status, connectPage(ctx.session, deps.connections.list(ctx.session.user.id), message));
  const back = (): AppResponse => ({ status: 303, headers: { location: "/connect" }, body: "" });

  router.get("/connect", "connect", (ctx) => {
    const code = ctx.req.url.searchParams.get("e");
    return render(ctx, 200, code === null ? undefined : CONNECT_MESSAGES[code]);
  });

  router.get("/connect/guide/:tool", "connect", (ctx) => {
    const guide = guideFor(ctx.params.tool ?? "");
    if (guide === undefined) return htmlResponse(404, "<p>No hay una guía para esa herramienta.</p>");
    return htmlResponse(200, guidePage(ctx.session, guide));
  });

  router.get("/connect/google/start", "connect", (ctx) => {
    const state = Buffer.from(deps.random.bytes(24)).toString("base64url");
    const pkce = createPkce(deps.random);
    deps.states.save(state, pkce.verifier, "connect_sheets", ctx.session.user.id);
    return redirect(deps.sheetsAuth.authorizationUrl(state, pkce.challenge).toString());
  });

  router.get("/connect/google/callback", "connect", async (ctx) => {
    const params = ctx.req.url.searchParams;
    const pending = deps.states.take(params.get("state") ?? "", "connect_sheets");
    if (params.get("error") !== null) return redirect("/connect?e=sheets_cancelled");
    if (pending === null || pending.userId !== ctx.session.user.id)
      return redirect("/connect?e=sheets_expired");
    const refreshToken = await deps.sheetsAuth.exchange(params.get("code") ?? "", pending.verifier);
    if (refreshToken === null) return redirect("/connect?e=sheets_error");
    deps.connections.saveSecret(ctx.session.user.id, "google_sheets", refreshToken);
    return redirect("/connect");
  });

  router.post("/connect/apify", "connect", async (ctx) => {
    const token = (ctx.req.form.get("token") ?? "").trim();
    if (token === "" || !(await deps.apify.validateToken(token))) {
      return render(
        ctx,
        422,
        "Apify no aceptó ese token. Revísalo en tu cuenta de Apify y vuelve a intentarlo.",
      );
    }
    deps.connections.saveSecret(ctx.session.user.id, "apify", token);
    return back();
  });

  // Se registra antes de /connect/ai/:provider para que "preferred" no se tome como proveedor.
  router.post("/connect/ai/preferred", "connect", (ctx) => {
    const provider = ctx.req.form.get("provider") ?? "";
    if (!isAiProvider(provider) || !deps.connections.setPreferred(ctx.session.user.id, provider)) {
      return render(ctx, 422, "Elige un proveedor de IA que ya esté conectado.");
    }
    return back();
  });

  router.post("/connect/ai/:provider", "connect", async (ctx) => {
    const id = ctx.params.provider ?? "";
    const provider = isAiProvider(id) ? deps.aiProviders.get(id) : undefined;
    if (!isAiProvider(id) || provider === undefined) {
      return render(ctx, 422, "Solo se pueden conectar Claude, ChatGPT o Gemini.");
    }
    const key = (ctx.req.form.get("key") ?? "").trim();
    if (key === "" || !(await provider.validateKey(key))) {
      return render(ctx, 422, "El proveedor no aceptó esa llave de API. Revísala y vuelve a intentarlo.");
    }
    deps.connections.saveAiKey(ctx.session.user.id, id, key);
    return back();
  });

  router.post("/connect/:tool/disconnect", "connect", async (ctx) => {
    const tool = ctx.params.tool ?? "";
    if (!isTool(tool)) return render(ctx, 422, "Herramienta desconocida.");
    const userId = ctx.session.user.id;
    if (tool === "google_sheets") {
      const token = deps.connections.secretFor(userId, tool);
      if (token !== undefined) await deps.sheetsAuth.revoke(token);
    }
    deps.connections.remove(userId, tool);
    return back();
  });
}
