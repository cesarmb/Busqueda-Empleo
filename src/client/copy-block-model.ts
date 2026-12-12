// 006, SC-005: qué hace "Copiar bloque". Copia exactamente el texto propuesto; si el navegador no deja usar el
// portapapeles, el texto se selecciona para copiarlo con Ctrl+C.

export const COPIED = "Copiado";
export const MANUAL_COPY = "Selecciona y copia con Ctrl+C";

export type CopyPlan =
  | { readonly action: "copy"; readonly text: string }
  | { readonly action: "select"; readonly message: string };

export function copyPlan(text: string, hasClipboard: boolean): CopyPlan {
  return hasClipboard ? { action: "copy", text } : { action: "select", message: MANUAL_COPY };
}

export function resultMessage(copied: boolean): string {
  return copied ? COPIED : MANUAL_COPY;
}
