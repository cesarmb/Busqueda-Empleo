// Conectar (FR-025 a FR-029): Google Sheets por OAuth, token de Apify y llaves de IA, validados antes de guardar.
import { createPkce } from "../../adapters/google/oidc.js";
import type { RandomSource } from "../../domain/ports.js";
import {
  type AiProvider,
  isAiProvider,
  type ModelCatalog,
  type ModelCheck,
  providerList,
  type RankingProvider,
} from "../../domain/ranking-provider.js";
import type { PublishingAccount, PublishingService } from "../../domain/studio/publishing-port.js";
import type { ConnectionsRepo, ConnectionTool } from "../../storage/repositories/connections.js";
import type { OAuthStatesRepo } from "../../storage/repositories/oauth-states.js";
import type { StudioSettingsRepo } from "../../storage/repositories/studio-settings.js";
import { validateOpenRouterModel } from "../../validation/openrouter.js";
import { type AppResponse, type AuthedRouteContext, type Router, redirect } from "../router.js";
import { CONNECT_MESSAGES, connectPage } from "../views/connect.js";
import { guideFor, guidePage } from "../views/guides.js";
import { htmlResponse } from "./auth.js";

export interface SheetsAuth {
  authorizationUrl(state: string, codeChallenge: string): URL;
  exchange(code: string, verifier: string): Promise<string | null>;
  revoke(token: string): Promise<void>;
}

const TOOLS: readonly ConnectionTool[] = [
  "google_sheets",
  "apify",
  "ai_anthropic",
  "ai_openai",
  "ai_gemini",
  "ai_openrouter",
  "publora",
];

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
    /** Publicar en LinkedIn (003, FR-001, FR-002). */
    readonly publishing: PublishingService;
    readonly settings: StudioSettingsRepo;
    /** 004: valida la llave y el modelo de OpenRouter sin gastar (research R5). */
    readonly modelCatalog: ModelCatalog;
  },
): void {
  /** Mientras no haya cuenta elegida, se piden las de la llave para elegir (sin costo). */
  const publoraState = async (ctx: AuthedRouteContext) => {
    const userId = ctx.session.user.id;
    if (!ctx.session.sections.includes("linkedin_publish")) return undefined;
    const chosen = deps.settings.get(userId);
    const key = deps.connections.secretFor(userId, "publora");
    let accounts: readonly PublishingAccount[] = [];
    if (key !== undefined && chosen.publoraPlatformId === null) {
      const out = await deps.publishing.accounts(key, new AbortController().signal);
      if (out.ok) accounts = out.value;
      else if (out.error === "invalid_key") deps.connections.markExpired(userId, "publora");
    }
    return { accounts, chosenName: chosen.publoraAccountName };
  };
  const render = async (ctx: AuthedRouteContext, status: number, message?: string): Promise<AppResponse> => {
    const publora = await publoraState(ctx);
    return htmlResponse(
      status,
      connectPage(ctx.session, deps.connections.list(ctx.session.user.id), message, publora),
    );
  };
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

  // Publora: solo con el permiso de publicar. La llave se comprueba listando sus cuentas antes de guardarla.
  router.post("/connect/publora", "linkedin_publish", async (ctx) => {
    const userId = ctx.session.user.id;
    const key = (ctx.req.form.get("key") ?? "").trim();
    if (key === "") return render(ctx, 422, "Escribe tu llave de Publora.");
    const out = await deps.publishing.accounts(key, new AbortController().signal);
    if (!out.ok) {
      return out.error === "invalid_key"
        ? render(
            ctx,
            422,
            "Publora no aceptó esa llave. Revísala en tu cuenta de Publora y vuelve a intentarlo.",
          )
        : render(ctx, 503, "Publora no respondió. Vuelve a intentarlo en unos minutos.");
    }
    if (out.value.length === 0) {
      return render(
        ctx,
        422,
        "Esa llave no tiene ninguna cuenta de LinkedIn conectada en Publora. Conéctala allá primero.",
      );
    }
    deps.connections.saveSecret(userId, "publora", key);
    const [only] = out.value;
    deps.settings.setAccount(
      userId,
      out.value.length === 1 && only !== undefined ? only.platformId : null,
      out.value.length === 1 && only !== undefined ? only.name : null,
    );
    return back();
  });

  router.post("/connect/publora/account", "linkedin_publish", async (ctx) => {
    const userId = ctx.session.user.id;
    const key = deps.connections.secretFor(userId, "publora");
    if (key === undefined) return render(ctx, 409, "Conecta primero tu llave de Publora.");
    const out = await deps.publishing.accounts(key, new AbortController().signal);
    if (!out.ok) return render(ctx, 503, "Publora no respondió. Vuelve a intentarlo en unos minutos.");
    const account = out.value.find((a) => a.platformId === (ctx.req.form.get("platformId") ?? ""));
    if (account === undefined)
      return render(ctx, 422, "Elige una de las cuentas de LinkedIn de tu llave de Publora.");
    deps.settings.setAccount(userId, account.platformId, account.name);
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

  /** 004, contracts/http-routes.md: el modelo escrito, ya revisado sin costo; o la respuesta de error. */
  const checkedModel = async (
    ctx: AuthedRouteContext,
    apiKey: string,
  ): Promise<{ readonly model: string } | { readonly response: AppResponse }> => {
    const parsed = validateOpenRouterModel(ctx.req.form.get("model") ?? "");
    if (!parsed.ok) return { response: await render(ctx, 422, OPENROUTER_MESSAGES[parsed.error]) };
    const check = await deps.modelCatalog.checkModel(apiKey, parsed.model);
    if (check === "ok") return { model: parsed.model };
    return { response: await render(ctx, check === "unavailable" ? 503 : 422, OPENROUTER_MESSAGES[check]) };
  };

  // Se registra antes de /connect/ai/:provider para que "openrouter/model" no se tome como proveedor.
  router.post("/connect/ai/openrouter/model", "connect", async (ctx) => {
    const userId = ctx.session.user.id;
    const apiKey = deps.connections.secretFor(userId, "ai_openrouter");
    if (apiKey === undefined) return render(ctx, 409, "Conecta primero tu llave de OpenRouter.");
    const checked = await checkedModel(ctx, apiKey);
    if ("response" in checked) return checked.response;
    deps.connections.setModel(userId, checked.model);
    return back();
  });

  router.post("/connect/ai/:provider", "connect", async (ctx) => {
    const id = ctx.params.provider ?? "";
    if (id === "openrouter") {
      const key = (ctx.req.form.get("key") ?? "").trim();
      if (key === "" || !(await deps.modelCatalog.validateKey(key)))
        return render(ctx, 422, OPENROUTER_MESSAGES.key);
      const checked = await checkedModel(ctx, key);
      if ("response" in checked) return checked.response;
      deps.connections.saveAiKey(ctx.session.user.id, "openrouter", key, checked.model);
      return back();
    }
    const provider = isAiProvider(id) ? deps.aiProviders.get(id) : undefined;
    if (!isAiProvider(id) || provider === undefined) {
      return render(ctx, 422, `Solo se pueden conectar ${providerList()}.`);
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
    if (tool === "publora") deps.settings.setAccount(userId, null, null);
    return back();
  });
}

/** 004, contracts/http-routes.md: lo que ve la persona cuando la llave o el modelo de OpenRouter no sirven. */
const OPENROUTER_MESSAGES: Readonly<Record<Exclude<ModelCheck, "ok"> | "key" | "format", string>> = {
  key: "OpenRouter rechazó tu llave. Revisa que la copiaste completa.",
  format: "Escribe el modelo como aparece en OpenRouter, por ejemplo autor/modelo.",
  free: "Los modelos gratuitos de OpenRouter no se aceptan: pueden guardar lo que envías. Elige uno de pago.",
  not_found: "Ese modelo no existe en OpenRouter; revisa cómo lo escribiste.",
  no_file_input:
    "Ese modelo no lee PDF por sí mismo, y el portal no manda tu CV por lectores intermedios. Elige otro.",
  no_private_endpoint:
    "Ese modelo no tiene servidores que cumplan la privacidad del portal (no guardar ni entrenar con tus datos) y la respuesta estricta. Elige otro.",
  privacy_unverifiable:
    "No pudimos confirmar con OpenRouter qué servidores no guardan tus datos, y sin eso el portal no envía nada. Revisa la privacidad de tu cuenta de OpenRouter o intenta más tarde.",
  unavailable: "OpenRouter no respondió. Intenta en unos minutos; no se guardó nada.",
};
