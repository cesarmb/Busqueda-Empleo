// 003, FR-022 y FR-024 (research R10): quien interactuó se clasifica con reglas propias sobre su titular, con el motivo
// a la vista, y de ahí sale un seguimiento corto: reclutadores y posibles clientes primero.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyHeadline, groupFor, suggestFollowUps } from "../../../../src/domain/studio/classify.js";
import type { Engager } from "../../../../src/domain/studio/types.js";

describe("clasificar por el titular", () => {
  it("reconoce reclutamiento, dirección y oficio técnico en español y en inglés, con su motivo", () => {
    assert.deepEqual(classifyHeadline("Technical Recruiter at Nimbus"), {
      class: "recruiter",
      reason: 'titular contiene "recruiter"',
    });
    assert.equal(classifyHeadline("Reclutadora TI | Atracción de talento").class, "recruiter");
    assert.equal(classifyHeadline("Coordinadora de Recursos Humanos").class, "recruiter");
    assert.equal(classifyHeadline("CTO en Fintech Sur").class, "buyer");
    assert.equal(classifyHeadline("Directora de Tecnología").class, "buyer");
    assert.equal(classifyHeadline("Engineering Manager").class, "buyer", "dirigir pesa más que el oficio");
    assert.equal(classifyHeadline("Desarrollador Java Senior").class, "peer");
    assert.equal(classifyHeadline("Senior Software Engineer").class, "peer");
  });

  it("reclutamiento gana sobre dirección: un Talent Manager es reclutador", () => {
    assert.equal(classifyHeadline("Talent Manager | Hiring Java engineers").class, "recruiter");
  });

  it("sin señal queda sin clasificar, y no confunde Ingeniería (carrera) con ingeniero (oficio)", () => {
    assert.deepEqual(classifyHeadline("Contadora pública"), {
      class: "unknown",
      reason: "el titular no dice si recluta, dirige o hace tecnología",
    });
    assert.equal(classifyHeadline("Estudiante de Ingeniería en Computación").class, "unknown");
    assert.equal(classifyHeadline("").class, "unknown");
  });

  it("cada clase va a su grupo del plan; sin clasificar no tiene grupo", () => {
    assert.equal(groupFor("recruiter"), "buyer");
    assert.equal(groupFor("buyer"), "buyer");
    assert.equal(groupFor("peer"), "peer");
    assert.equal(groupFor("other"), "reach");
    assert.equal(groupFor("unknown"), null);
  });
});

const engager = (id: string, over: Partial<Engager>): Engager => ({
  id,
  draftId: "d",
  name: id,
  headline: "",
  company: null,
  profileUrl: null,
  kind: "liker",
  class: "unknown",
  classReason: "",
  classSource: "rules",
  fetchedAt: "",
  ...over,
});

describe("seguimiento sugerido", () => {
  it("hasta 10, reclutadores y posibles clientes primero, quien comentó antes que quien solo reaccionó", () => {
    const list = [
      engager("p1", { class: "peer" }),
      engager("b1", { class: "buyer" }),
      engager("r1", { class: "recruiter" }),
      engager("r2", { class: "recruiter", kind: "commenter" }),
      engager("o1", { class: "other" }),
      engager("u1", { class: "unknown" }),
      ...Array.from({ length: 12 }, (_, i) => engager(`p${i + 2}`, { class: "peer" })),
    ];
    const out = suggestFollowUps(list);
    assert.equal(out.length, 10);
    assert.deepEqual(
      out.slice(0, 4).map((s) => [s.engager.id, s.action]),
      [
        ["r2", "Escríbele"],
        ["r1", "Escríbele"],
        ["b1", "Agrégala a tus cuentas"],
        ["p1", "Conecta"],
      ],
    );
    assert.ok(!out.some((s) => s.engager.class === "other" || s.engager.class === "unknown"));
  });
});
