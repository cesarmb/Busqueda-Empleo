import { fileURLToPath } from "node:url";
import { createCipher } from "./adapters/crypto.js";
import {
  buildAuthorizationUrl,
  exchangeCodeForIdToken,
  googleJwks,
  verifyGoogleIdToken,
} from "./adapters/google/oidc.js";
import { fetchTransport } from "./adapters/http-client.js";
import { nodeRandom, systemClock, uuidIds } from "./adapters/system.js";
import { loadConfig } from "./config.js";
import { createLogger } from "./logging.js";
import { migrate, openDatabase } from "./storage/db.js";
import { createOAuthStatesRepo } from "./storage/repositories/oauth-states.js";
import { createUsersRepo } from "./storage/repositories/users.js";
import { seedAdmin } from "./storage/seed.js";
import { type GoogleLogin, registerAuthRoutes } from "./web/handlers/auth.js";
import { createRouter } from "./web/router.js";
import { createAppServer } from "./web/server.js";
import { createSessionStore, SESSION_COOKIE } from "./web/session.js";

const logger = createLogger();
const config = loadConfig(process.env);

const db = openDatabase(config.databasePath);
migrate(db);

const cipher = createCipher(config.dataEncryptionKey, nodeRandom);
const users = createUsersRepo(db, systemClock, uuidIds);
seedAdmin(users, config.seedAdminEmail);

const sessions = createSessionStore({
  db,
  clock: systemClock,
  random: nodeRandom,
  users,
  secureCookies: config.isProduction,
});
const states = createOAuthStatesRepo(db, systemClock, cipher);
const loginRedirect = new URL("/auth/google/callback", config.publicBaseUrl).toString();

const google: GoogleLogin = {
  authorizationUrl: (state, codeChallenge) =>
    buildAuthorizationUrl({
      clientId: config.googleClientId,
      redirectUri: loginRedirect,
      state,
      codeChallenge,
    }),
  async emailFromCode(code, verifier) {
    const idToken = await exchangeCodeForIdToken(fetchTransport, {
      code,
      verifier,
      clientId: config.googleClientId,
      clientSecret: config.googleClientSecret,
      redirectUri: loginRedirect,
    });
    if (idToken === null) return null;
    const verified = await verifyGoogleIdToken(idToken, {
      clientId: config.googleClientId,
      jwks: googleJwks,
      now: systemClock.now(),
    });
    return verified.ok ? verified.email : null;
  },
};

const router = createRouter({
  resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
});
registerAuthRoutes(router, { google, states, users, sessions, random: nodeRandom });

const publicDir = fileURLToPath(new URL("../../public/", import.meta.url));
const port = Number(process.env.PORT ?? "3000");
createAppServer({ router, isProduction: config.isProduction, publicDir, logger }).listen(port, () => {
  logger.info("server.started", { port, production: config.isProduction });
});
