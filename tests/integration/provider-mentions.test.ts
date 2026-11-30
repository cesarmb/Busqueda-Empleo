// 004 FR-016: los avisos que piden conectar una IA nombran a todos los proveedores y salen de la lista, para que un
// proveedor nuevo no obligue a buscar textos sueltos.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { providerList } from "../../src/domain/ranking-provider.js";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";

/** El aviso puede partirse en dos renglones del HTML: se compara con los espacios juntos. */
const flat = (body: unknown) => String(body).replace(/\s+/g, " ");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith(".ts") ? [join(dir, e.name)] : [],
  );
}

describe("avisos que nombran a los proveedores de IA", () => {
  it("sin IA conectada, Buscar y las fases del estudio nombran a los cuatro proveedores", async () => {
    const w = fullApp();
    const admin = await w.login(ADMIN_EMAIL);
    const list = providerList();
    assert.match(list, /OpenRouter/);
    for (const path of [
      "/search",
      "/linkedin?phase=create",
      "/linkedin?phase=community",
      "/linkedin?phase=metrics",
    ]) {
      const res = await admin.get(path);
      assert.equal(res.status, 200, path);
      assert.ok(flat(res.body).includes(list), `${path} no nombra a los cuatro`);
    }
  });

  it("las rutas del estudio que necesitan IA responden 409 con la lista completa", async () => {
    const w = fullApp();
    const admin = await w.login(ADMIN_EMAIL);
    for (const [path, form] of [
      ["/linkedin/interview", { confirm: "yes" }],
      [
        "/linkedin/community/draft",
        {
          confirm: "yes",
          url: "https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000555/",
          sourceText: "Un post de otra persona.",
        },
      ],
    ] as const) {
      const res = await admin.post(path, form);
      assert.equal(res.status, 409, path);
      assert.ok(flat(res.body).includes(providerList()), `${path} no nombra a los cuatro`);
    }
  });

  it("ningún archivo de la web tiene la lista escrita a mano", () => {
    for (const file of sources("src/web")) {
      const text = readFileSync(file, "utf8").replace(/\s+/g, " ");
      assert.ok(!/Claude, ChatGPT (o|y) Gemini/.test(text), file);
    }
  });
});
