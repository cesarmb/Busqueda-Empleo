// Pantallas angostas: las tablas de administración no deben esconder las acciones fuera de la vista.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const CSS = readFileSync("public/css/app.css", "utf8");

function narrowRules(): string {
  const start = CSS.indexOf("@media (max-width: 720px)");
  assert.ok(start >= 0, "existe la regla para pantallas angostas");
  return CSS.slice(start);
}

describe("pantallas angostas", () => {
  it("en Administrar usuarios cada persona se muestra como tarjeta con el nombre de cada campo", () => {
    const rules = narrowRules();
    assert.match(rules, /\.admin-users thead\s*\{[^}]*(display:\s*none|clip)/);
    assert.match(rules, /\.admin-users tr[\s,][^{]*\{[^}]*display:\s*block/);
    assert.match(rules, /\.admin-users td::before\s*\{[^}]*content:\s*attr\(data-label\)/);
  });

  it("006: la barra de fases cabe con sus 6 pasos", () => {
    assert.match(narrowRules(), /\.phases ol\s*\{[^}]*grid-template-columns:\s*repeat\(6,/);
  });

  it("006: el marcador y las tarjetas del perfil van en una sola columna; en escritorio, en rejilla", () => {
    const rules = narrowRules();
    assert.match(rules, /\.criteria-cards\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
    assert.match(rules, /\.profile-form \.actions\s*\{[^}]*flex-direction:\s*column/);
    const desktop = CSS.slice(0, CSS.indexOf("@media (max-width: 720px)"));
    assert.match(desktop, /\.criteria-cards\s*\{[^}]*display:\s*grid/);
    assert.match(desktop, /\.profile-total\s*\{[^}]*font-size/);
  });

  it("006: la comparativa va en dos columnas en escritorio y apilada en pantallas angostas, sin desbordes", () => {
    const desktop = CSS.slice(0, CSS.indexOf("@media (max-width: 720px)"));
    assert.match(
      desktop,
      /\.compare-columns\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/,
    );
    assert.match(desktop, /\.compare-text\s*\{[^}]*white-space:\s*pre-wrap/);
    assert.match(desktop, /\.compare-text\s*\{[^}]*overflow-wrap:\s*anywhere/);
    assert.match(narrowRules(), /\.compare-columns\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
  });
});
