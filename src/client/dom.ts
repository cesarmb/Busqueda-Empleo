// Tipos mínimos del DOM que reciben las envolturas del navegador por parámetro, para poder
// probarlas con un `document` falso (constitución, principio I).

export interface MinimalElement {
  textContent: string | null;
  readonly dataset: Record<string, string | undefined>;
  hidden: boolean;
  querySelector(selector: string): MinimalElement | null;
}

export interface MinimalDocument {
  querySelector(selector: string): MinimalElement | null;
}
