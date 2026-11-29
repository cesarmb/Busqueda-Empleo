// 002, FR-020: los cinco calificadores, de 0 a 100 (más alto = más humano).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { burstiness, fingerprint, specificity, voice } from "../../../../src/shared/humanizer/checks.js";

describe("Burstiness: variación del largo de las frases", () => {
  it("frases del mismo largo dan una nota baja", () => {
    const flat =
      "El equipo trabajó mucho durante todo el año pasado. La empresa creció mucho durante todo el año pasado. " +
      "Los clientes compraron mucho durante todo el año pasado. Los resultados mejoraron mucho durante todo el año.";
    assert.ok(burstiness(flat).score < 40, String(burstiness(flat).score));
  });

  it("frases cortas y largas mezcladas dan una nota alta", () => {
    const varied =
      "Me equivoqué. Durante tres meses intenté convencer a todo el equipo de reescribir el servicio de pagos " +
      "desde cero, con un plan que nadie había pedido y que nadie terminó de entender. Nadie quiso. " +
      "Así que lo dividí en pasos chicos y medibles. Funcionó.";
    assert.ok(burstiness(varied).score > 70, String(burstiness(varied).score));
  });
});

describe("Specificity: datos concretos", () => {
  it("sin números, fechas ni nombres la nota es baja", () => {
    const vague =
      "Mejoré mucho el proceso del equipo. Todos quedaron contentos con los resultados. Fue un gran año.";
    assert.ok(specificity(vague).score < 40, String(specificity(vague).score));
  });

  it("cifras, fechas, nombres propios y siglas suben la nota", () => {
    const concrete =
      "En marzo de 2026 bajé el despliegue de 45 a 6 minutos en Acme. Lo hicimos 3 personas con Java y AWS. " +
      "El costo bajó 38%.";
    assert.ok(specificity(concrete).score > 70, String(specificity(concrete).score));
  });

  it("la palabra con mayúscula al empezar una frase no cuenta como nombre propio", () => {
    assert.ok(specificity("Hoy aprendí algo. Mañana sigo. Luego descanso.").score < 40);
  });
});

describe("Fingerprint: marcas tipográficas", () => {
  it("un texto limpio saca 100", () => {
    assert.equal(fingerprint("Hoy terminé el proyecto, por fin.", "es").score, 100);
  });

  it("marca la raya larga, la raya media como separador y los caracteres invisibles", () => {
    const text = "Trabajé duro — y valió la pena.​ Fue largo – pero salió.";
    const { score, marks } = fingerprint(text, "es");
    assert.ok(score < 55, String(score));
    assert.deepEqual(
      marks.map((m) => m.kind),
      ["dash", "invisible", "dash"],
    );
    const dash = marks[0];
    assert.equal(text.slice(dash?.start, dash?.end), "—");
    assert.ok(dash?.suggestion !== "");
  });

  it("detecta los invisibles de formato: U+200B, U+200C, U+200D, U+2060, U+FEFF y U+00AD", () => {
    for (const cp of ["​", "‌", "‍", "⁠", "﻿", "­"]) {
      const { marks } = fingerprint(`Hola${cp}mundo.`, "es");
      assert.deepEqual(
        marks.map((m) => m.kind),
        ["invisible"],
        `U+${cp.codePointAt(0)?.toString(16).toUpperCase()}`,
      );
    }
  });

  it("las comillas angulares « » son normales en español y los rangos con raya media no cuentan", () => {
    assert.equal(fingerprint("Me dijo «hazlo ya» y lo hice entre 2020–2024.", "es").score, 100);
  });

  it("las comillas tipográficas cuentan como marca en inglés", () => {
    const { marks } = fingerprint("She said “ship it” and we did.", "en");
    assert.deepEqual(
      marks.map((m) => m.kind),
      ["typography", "typography"],
    );
  });
});

describe("Voice: naturalidad", () => {
  it("en español, primera persona y preguntas suenan naturales", () => {
    const natural =
      "Yo también lo dudé. ¿Te ha pasado? A mí me tomó un año entenderlo y todavía me equivoco.";
    assert.ok(voice(natural, "es").score >= 60, String(voice(natural, "es").score));
  });

  it("en español, lo impersonal suena a manual", () => {
    const stiff =
      "Se recomienda considerar la implementación de buenas prácticas. Es fundamental establecer procesos " +
      "adecuados para la organización.";
    assert.ok(voice(stiff, "es").score < 50, String(voice(stiff, "es").score));
  });

  it("en inglés, las contracciones y la primera persona suben la nota", () => {
    const natural =
      "I didn't plan it. I'd tried three times and it wasn't working. So I quit. What would you do?";
    const formal =
      "It is important to consider the implementation of best practices. Organizations should establish " +
      "adequate processes.";
    assert.ok(voice(natural, "en").score >= 60, String(voice(natural, "en").score));
    assert.ok(voice(formal, "en").score < 50, String(voice(formal, "en").score));
  });
});
