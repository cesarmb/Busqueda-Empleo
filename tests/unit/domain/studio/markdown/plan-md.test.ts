// 002, FR-011 y SC-005: el plan se exporta e importa como plan.md sin perder ningún campo reconocido.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { exportPlanMd, importPlanMd } from "../../../../../src/domain/studio/markdown/plan-md.js";
import type { WeekPlan } from "../../../../../src/domain/studio/types.js";

const PLAN: WeekPlan = {
  days: [
    { mode: "engage" },
    {
      mode: "post",
      pillar: "Prueba social",
      formulaId: "F4",
      time: "08:15",
      language: "es",
      topic: "Dejé de aplicar a ciegas",
    },
    { mode: "engage" },
    {
      mode: "post",
      pillar: "Opinión",
      formulaId: "F10",
      time: "18:00",
      language: "en",
      topic: "Why blind applying fails - a rant",
    },
    { mode: "engage" },
    { mode: "engage" },
    { mode: "post", pillar: "Historia", formulaId: "F21", time: "09:30", language: "es", topic: "" },
  ],
  accounts: [
    { group: "reach", name: "Ana López", url: "https://www.linkedin.com/in/ana" },
    { group: "reach", name: "Reclutadora Tech", url: null },
    { group: "peer", name: "Luis", url: null },
    { group: "buyer", name: "Globex RH", url: "https://www.linkedin.com/company/globex" },
  ],
};

describe("plan.md", () => {
  it("exportar y volver a importar conserva el 100 % de los campos (SC-005)", () => {
    const md = exportPlanMd("2026-11-30", PLAN);
    const back = importPlanMd(md);
    assert.equal(back.weekStart, "2026-11-30");
    assert.deepEqual(back.plan, PLAN);
    assert.deepEqual(back.ignored, []);
  });

  it("se lee como el plan.md de las skills: un día por línea y el bloque ENGAGE", () => {
    const md = exportPlanMd("2026-11-30", PLAN);
    assert.match(md, /^WEEK OF 2026-11-30$/m);
    assert.match(md, /^MON {2}engage only$/m);
    assert.match(
      md,
      /^TUE {2}08:15 {2}Prueba social {2}#F4 Confesión con fecha {2}- Dejé de aplicar a ciegas \[es\]$/m,
    );
    assert.match(md, /^ENGAGE/m);
  });

  it("acepta horas como 8:15am y fórmulas como #4, e informa las líneas que no reconoce", () => {
    const md = [
      "WEEK OF 2026-11-30",
      "",
      "MON  engage only",
      "TUE  8:15am  PROOF  #17 Time Anchor  - the rebuild",
      "WED  esto no es un día válido",
      "Una nota suelta",
      "",
      "ENGAGE  (5 reach / 3 peers / 2 buyers)",
      "  reach  Ana López  https://www.linkedin.com/in/ana",
      "  otro   Nadie",
    ].join("\n");
    const result = importPlanMd(md);
    assert.deepEqual(result.plan.days[1], {
      mode: "post",
      pillar: "PROOF",
      formulaId: "F17",
      time: "08:15",
      language: "es",
      topic: "the rebuild",
    });
    assert.deepEqual(
      result.plan.days[2],
      { mode: "engage" },
      "un día que no se entiende queda como solo interactuar",
    );
    assert.deepEqual(result.plan.accounts, [
      { group: "reach", name: "Ana López", url: "https://www.linkedin.com/in/ana" },
    ]);
    assert.deepEqual(result.ignored, ["WED  esto no es un día válido", "Una nota suelta", "otro   Nadie"]);
  });

  it("sin la línea WEEK OF no hay semana", () => {
    assert.equal(importPlanMd("MON  engage only").weekStart, null);
  });

  it("acepta días y grupos en español y horas de 12 horas", () => {
    const md = [
      "MIÉ  6:30 pm  Opinión  #F2 - Tema [en]",
      "JUE  12:05 am  Historia  #F3",
      "DOM  solo interactuar",
      "VIE  13:00 pm  Mala  #F1",
      "SAB  25:00  Mala  #F1",
      "LUN  08:00  Mala  #F99",
      "ENGAGE",
      "  alcance  Ana",
      "  clientes  Globex  http://inseguro.example",
    ].join("\n");
    const { plan, ignored } = importPlanMd(md);
    assert.deepEqual(plan.days[2], {
      mode: "post",
      pillar: "Opinión",
      formulaId: "F2",
      time: "18:30",
      language: "en",
      topic: "Tema",
    });
    assert.equal(plan.days[3]?.mode === "post" ? plan.days[3].time : "", "00:05");
    assert.equal(plan.days[6]?.mode, "engage");
    assert.equal(ignored.length, 3, "13 pm, 25:00 y #F99 no se reconocen");
    assert.deepEqual(plan.accounts, [
      { group: "reach", name: "Ana", url: null },
      { group: "buyer", name: "Globex", url: null },
    ]);
  });
});
