// T001: el código del navegador se compila desde `src/` (cliente y código compartido con el servidor), así que sus
// archivos viven en /static/js/client/ y /static/js/shared/.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { portalsPage } from "../../../src/web/views/portals.js";
import { searchDetailPage } from "../../../src/web/views/search.js";
import { ADMIN_EMAIL, fullApp } from "../../helpers/full-app.js";

const session = {
  user: { id: "u", name: "Ana", email: "ana@b.mx", role: "user" as const, status: "active" as const },
  sections: ["home" as const, "search" as const, "portals" as const],
  csrfToken: "t",
};

describe("rutas de los scripts del navegador", () => {
  it("la configuración del cliente compila src/client y src/shared desde src/", () => {
    const config = JSON.parse(readFileSync("tsconfig.client.json", "utf8")) as {
      compilerOptions: { rootDir: string; outDir: string };
      include: string[];
    };
    assert.equal(config.compilerOptions.rootDir, "src");
    assert.equal(config.compilerOptions.outDir, "public/js");
    assert.deepEqual(config.include, ["src/client/**/*.ts", "src/shared/**/*.ts"]);
  });

  it("Portales y el avance de búsqueda cargan sus scripts desde /static/js/client/", () => {
    assert.match(String(portalsPage(session, [], false)), /src="\/static\/js\/client\/portal-toggles\.js"/);
    const job = {
      id: "j",
      userId: "u",
      filters: {
        topics: ["java"],
        windowDays: 30 as const,
        modalities: ["remote" as const],
        location: "",
        salaryFloor: null,
      },
      portals: ["occ" as const],
      status: "running" as const,
      progress: [],
      withRanking: false,
      rankingProvider: null,
      rankingStatus: "none" as const,
      rankingError: null,
      rankingStartedAt: null,
      createdAt: "2026-11-29T18:00:00.000Z",
      finishedAt: null,
    };
    const html = String(searchDetailPage({ session, job, rows: [], page: 1, pageSize: 50, total: 0 }));
    assert.match(html, /src="\/static\/js\/client\/search-progress\.js"/);
  });

  it("006: la Fase 0 carga copy-block.js y disable-on-submit.js desde /static/js/client/", async () => {
    const w = fullApp();
    const admin = await w.login(ADMIN_EMAIL);
    const body = String((await admin.get("/linkedin?phase=profile")).body);
    assert.match(body, /src="\/static\/js\/client\/copy-block\.js"/);
    assert.match(body, /src="\/static\/js\/client\/disable-on-submit\.js"/);
  });
});
