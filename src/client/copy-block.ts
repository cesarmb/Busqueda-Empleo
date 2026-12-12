// 006: los botones "Copiar bloque" de la Fase 0. Cada uno apunta con data-copy-target al bloque que copia y con
// data-copy-status a su región aria-live. Sin JavaScript el texto sigue visible y se puede seleccionar a mano.
import { copyPlan, resultMessage } from "./copy-block-model.js";

export interface CopyButton {
  readonly dataset: Record<string, string | undefined>;
  addEventListener(type: "click", listener: () => void): void;
}

export interface CopyTextElement {
  textContent: string | null;
}

export interface CopyDocument {
  querySelectorAll(selector: string): ArrayLike<CopyButton>;
  getElementById(id: string): CopyTextElement | null;
}

export interface CopyDeps {
  readonly document: CopyDocument;
  readonly clipboard: { writeText(text: string): Promise<void> } | undefined;
  /** Deja seleccionado el texto del bloque. */
  readonly select: (element: CopyTextElement) => void;
}

/** Engancha los botones; devuelve cuántos. */
export function startCopyBlocks(deps: CopyDeps): number {
  const buttons = Array.from(deps.document.querySelectorAll("button[data-copy-target]"));
  for (const button of buttons) {
    button.addEventListener("click", () => {
      const block = deps.document.getElementById(button.dataset.copyTarget ?? "");
      if (block === null) return;
      const status = deps.document.getElementById(button.dataset.copyStatus ?? "");
      const say = (copied: boolean) => {
        if (!copied) deps.select(block);
        if (status !== null) status.textContent = resultMessage(copied);
      };
      const plan = copyPlan(block.textContent ?? "", deps.clipboard !== undefined);
      if (plan.action === "select" || deps.clipboard === undefined) {
        say(false);
        return;
      }
      deps.clipboard.writeText(plan.text).then(
        () => say(true),
        () => say(false),
      );
    });
  }
  return buttons.length;
}

interface BrowserGlobals {
  readonly document?: CopyDocument & {
    createRange?(): { selectNodeContents(node: unknown): void };
  };
  readonly navigator?: { readonly clipboard?: { writeText(text: string): Promise<void> } };
  getSelection?(): { removeAllRanges(): void; addRange(range: unknown): void } | null;
}

const g = globalThis as BrowserGlobals;
if (g.document !== undefined) {
  const { document } = g;
  startCopyBlocks({
    document,
    clipboard: g.navigator?.clipboard,
    select: (element) => {
      const range = document.createRange?.();
      const selection = g.getSelection?.();
      if (range === undefined || selection === null || selection === undefined) return;
      range.selectNodeContents(element);
      selection.removeAllRanges();
      selection.addRange(range);
    },
  });
}
