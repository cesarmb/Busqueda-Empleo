// 006, SC-005: un botón [data-copy-target] copia el texto del elemento al que apunta, avisa en su región aria-live y,
// sin portapapeles, deja el texto seleccionado para copiarlo a mano.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type CopyDocument, startCopyBlocks } from "../../../src/client/copy-block.js";

function page() {
  const status = { textContent: "" as string | null };
  const block = { textContent: "Propuesta del titular" as string | null };
  let click: (() => void) | undefined;
  const button = {
    dataset: { copyTarget: "proposal-headline", copyStatus: "proposal-headline-status" } as Record<
      string,
      string | undefined
    >,
    addEventListener: (_type: "click", listener: () => void) => {
      click = listener;
    },
  };
  const document: CopyDocument = {
    querySelectorAll: () => [button],
    getElementById: (id) =>
      id === "proposal-headline" ? block : id === "proposal-headline-status" ? status : null,
  };
  return { document, status, block, click: () => click?.() };
}

const tick = () => new Promise((r) => setImmediate(r));

describe("Copiar bloque en el navegador", () => {
  it("copia el texto con el portapapeles y escribe Copiado", async () => {
    const p = page();
    const copied: string[] = [];
    const selected: unknown[] = [];
    assert.equal(
      startCopyBlocks({
        document: p.document,
        clipboard: { writeText: async (t) => void copied.push(t) },
        select: (el) => selected.push(el),
      }),
      1,
    );
    p.click();
    await tick();
    assert.deepEqual(copied, ["Propuesta del titular"]);
    assert.equal(p.status.textContent, "Copiado");
    assert.equal(selected.length, 0);
  });

  it("sin portapapeles selecciona el texto y pide copiar con Ctrl+C", async () => {
    const p = page();
    const selected: unknown[] = [];
    startCopyBlocks({ document: p.document, clipboard: undefined, select: (el) => selected.push(el) });
    p.click();
    await tick();
    assert.deepEqual(selected, [p.block]);
    assert.equal(p.status.textContent, "Selecciona y copia con Ctrl+C");
  });

  it("si el portapapeles falla también selecciona", async () => {
    const p = page();
    const selected: unknown[] = [];
    startCopyBlocks({
      document: p.document,
      clipboard: {
        writeText: async () => {
          throw new Error("sin permiso");
        },
      },
      select: (el) => selected.push(el),
    });
    p.click();
    await tick();
    assert.deepEqual(selected, [p.block]);
    assert.equal(p.status.textContent, "Selecciona y copia con Ctrl+C");
  });
});
