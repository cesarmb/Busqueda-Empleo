import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ageInDays, mexicoToday, parsePublished, withinWindow } from "../../../src/domain/dates.js";

describe("fechas en hora de México", () => {
  it("'hoy' se calcula en hora de México y no en UTC", () => {
    // 2026-11-27 02:00 UTC todavía es 26 de noviembre en Ciudad de México.
    assert.equal(mexicoToday(new Date("2026-11-27T02:00:00Z")), "2026-11-26");
    assert.equal(mexicoToday(new Date("2026-11-27T12:00:00Z")), "2026-11-27");
  });
});

describe("parsePublished", () => {
  const today = "2026-11-27";

  it("fecha exacta en ISO o con hora", () => {
    assert.deepEqual(parsePublished("2026-11-20", today), { publishedOn: "2026-11-20", approx: false });
    assert.deepEqual(parsePublished("2026-11-20T10:00:00Z", today), {
      publishedOn: "2026-11-20",
      approx: false,
    });
  });

  it("fecha exacta en formato dd/mm/aaaa", () => {
    assert.deepEqual(parsePublished("26/11/2026", today), { publishedOn: "2026-11-26", approx: false });
  });

  it("minutos, horas, hoy y ayer dan fecha exacta", () => {
    assert.deepEqual(parsePublished("Hace 8 minutos", today), { publishedOn: "2026-11-27", approx: false });
    assert.deepEqual(parsePublished("hace 13 horas", today), { publishedOn: "2026-11-27", approx: false });
    assert.deepEqual(parsePublished("Hoy", today), { publishedOn: "2026-11-27", approx: false });
    assert.deepEqual(parsePublished("Ayer", today), { publishedOn: "2026-11-26", approx: false });
  });

  it("días dan fecha exacta", () => {
    assert.deepEqual(parsePublished("Hace 3 días", today), { publishedOn: "2026-11-24", approx: false });
    assert.deepEqual(parsePublished("hace 1 dia", today), { publishedOn: "2026-11-26", approx: false });
  });

  it("semanas y meses quedan como aproximados", () => {
    assert.deepEqual(parsePublished("hace 3 semanas", today), {
      publishedOn: "Hace ~3 semanas",
      approx: true,
    });
    assert.deepEqual(parsePublished("Hace una semana", today), {
      publishedOn: "Hace ~1 semana",
      approx: true,
    });
    assert.deepEqual(parsePublished("hace un mes", today), { publishedOn: "Hace ~1 mes", approx: true });
    assert.deepEqual(parsePublished("Publicado hace más de 15 días", today), {
      publishedOn: "Hace ~15 días",
      approx: true,
    });
  });

  it("texto desconocido devuelve null", () => {
    assert.equal(parsePublished("algún día", today), null);
  });
});

describe("edad y ventana", () => {
  const today = "2026-11-27";

  it("calcula la edad en días de fechas exactas y aproximadas", () => {
    assert.equal(ageInDays({ publishedOn: "2026-11-20", approx: false }, today), 7);
    assert.equal(ageInDays({ publishedOn: "Hace ~3 semanas", approx: true }, today), 21);
    assert.equal(ageInDays({ publishedOn: "Hace ~1 mes", approx: true }, today), 30);
    assert.equal(ageInDays({ publishedOn: "Hace ~15 días", approx: true }, today), 15);
  });

  it("filtra por la ventana de días", () => {
    assert.equal(withinWindow({ publishedOn: "2026-10-28", approx: false }, today, 30), true);
    assert.equal(withinWindow({ publishedOn: "2026-10-27", approx: false }, today, 30), false);
    assert.equal(withinWindow({ publishedOn: "Hace ~1 mes", approx: true }, today, 30), true);
    assert.equal(withinWindow({ publishedOn: "Hace ~5 semanas", approx: true }, today, 30), false);
    assert.equal(withinWindow({ publishedOn: "2026-11-27", approx: false }, today, 1), true);
  });
});
