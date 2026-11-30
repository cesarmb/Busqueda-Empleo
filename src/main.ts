// Arranque del sitio con los adaptadores reales.
import { fileURLToPath } from "node:url";
import { createPoliteHttpClient, fetchTransport } from "./adapters/http-client.js";
import { nodeRandom, systemClock, uuidIds } from "./adapters/system.js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { CONFIRM_EVERY_MS } from "./jobs/confirm-publications.js";
import { createLogger } from "./logging.js";
import { migrate, openDatabase } from "./storage/db.js";
import { createAppServer } from "./web/server.js";

const DAY_MS = 24 * 60 * 60_000;

const logger = createLogger();
const config = loadConfig(process.env);
const db = openDatabase(config.databasePath);
migrate(db);

const app = createApp({
  config,
  db,
  clock: systemClock,
  random: nodeRandom,
  ids: uuidIds,
  logger,
  http: fetchTransport,
  portalHttp: createPoliteHttpClient({
    transport: fetchTransport,
    clock: systemClock,
    random: nodeRandom,
    minDelayMs: 500,
    maxDelayMs: 700,
    retryAfter429Ms: 3_000,
    max429Retries: 1,
    timeoutMs: 20_000,
  }),
});
app.queue.start();

// Purga diaria (data-model.md, Retención): al arrancar y cada 24 h.
const purge = () => {
  try {
    logger.info("retention.purged", { ...app.purge() });
  } catch (error) {
    logger.error("retention.failed", { error: String(error) });
  }
};
purge();
setInterval(purge, DAY_MS).unref();

// Revisión de los posts programados en Publora (003, research R3): cada 15 minutos, solo lectura y sin costo.
const confirm = () => {
  app
    .confirmPublications()
    .then((result) => {
      if (result.checked > 0) logger.info("publications.checked", { ...result });
    })
    .catch((error: unknown) => logger.error("publications.failed", { error: String(error) }));
};
setInterval(confirm, CONFIRM_EVERY_MS).unref();

const publicDir = fileURLToPath(new URL("../../public/", import.meta.url));
const port = Number(process.env.PORT ?? "3000");
createAppServer({ router: app.router, isProduction: config.isProduction, publicDir, logger }).listen(
  port,
  () => {
    logger.info("server.started", { port, production: config.isProduction });
  },
);
