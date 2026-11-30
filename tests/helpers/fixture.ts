// Lee un archivo de tests/fixtures/ (las pruebas corren desde la raíz del repositorio).
import { readFileSync } from "node:fs";

export function fixtureText(path: string): string {
  return readFileSync(`tests/fixtures/${path}`, "utf8");
}

export function fixtureJson<T = unknown>(path: string): T {
  return JSON.parse(fixtureText(path)) as T;
}
