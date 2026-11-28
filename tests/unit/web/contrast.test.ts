// T129: contraste de los colores de la hoja de estilos (WCAG 2.2: 4.5:1 para texto, 3:1 para el foco).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const CSS = readFileSync("public/css/app.css", "utf8");

function variable(name: string): string {
  const value = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(CSS)?.[1];
  if (value === undefined) throw new Error(`No está la variable --${name}`);
  return value;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

describe("contraste de colores", () => {
  it("el texto se lee sobre todos sus fondos (≥ 4.5:1)", () => {
    const [bg, surface, text, muted, accent, danger] = [
      "bg",
      "surface",
      "text",
      "muted",
      "accent",
      "danger",
    ].map(variable) as [string, string, string, string, string, string];
    const pairs: [string, string, string][] = [
      ["texto sobre fondo", text, bg],
      ["texto sobre tarjeta", text, surface],
      ["texto secundario sobre fondo", muted, bg],
      ["texto secundario sobre tarjeta", muted, surface],
      ["enlaces", accent, surface],
      ["texto de botones", "#ffffff", accent],
      ["avisos", danger, variable("danger-bg")],
      ["texto atenuado sobre superficie 2", muted, variable("surface-2")],
      ["éxito en la consola", variable("success"), surface],
      ["etiqueta de fallas", danger, surface],
    ];
    for (const [name, fg, back] of pairs) {
      assert.ok(contrast(fg, back) >= 4.5, `${name}: ${contrast(fg, back).toFixed(2)}:1`);
    }
  });

  it("el borde de los campos de formulario se distingue (≥ 3:1, WCAG 1.4.11)", () => {
    for (const back of [variable("bg"), variable("surface")]) {
      const ratio = contrast(variable("field"), back);
      assert.ok(ratio >= 3, `borde de campo: ${ratio.toFixed(2)}:1`);
    }
  });

  it("el foco visible usa un color que destaca (≥ 3:1) y cubre botones, enlaces y campos", () => {
    const rule = /([^{}]*:focus-visible[^{}]*)\{([^}]*)\}/.exec(CSS);
    assert.ok(rule, "hay una regla de :focus-visible");
    for (const el of ["button", "a", "input", "select", "textarea", "summary"]) {
      assert.match(rule[1] ?? "", new RegExp(`(^|[\\s,])${el}:focus-visible`), `${el} con foco visible`);
    }
    const color = /outline:\s*\d+px solid (var\(--([a-z]+)\)|#[0-9a-fA-F]{6})/.exec(rule[2] ?? "");
    assert.ok(color, "el foco tiene un contorno sólido");
    const hex = color[2] === undefined ? (color[1] ?? "") : variable(color[2]);
    for (const back of [variable("bg"), variable("surface")]) {
      assert.ok(contrast(hex, back) >= 3, `foco: ${contrast(hex, back).toFixed(2)}:1`);
    }
  });
});
