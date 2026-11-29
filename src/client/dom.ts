// Tipos mínimos del DOM que reciben las envolturas del navegador por parámetro, para poder
// probarlas con un `document` falso (constitución, principio I).

export interface MinimalElement {
  textContent: string | null;
  readonly dataset: Record<string, string | undefined>;
  hidden: boolean;
  querySelector(selector: string): MinimalElement | null;
  /** Para la barra de avance (`<progress>`): valor y máximo. */
  setAttribute?(name: string, value: string): void;
}

export interface MinimalDocument {
  querySelector(selector: string): MinimalElement | null;
}
