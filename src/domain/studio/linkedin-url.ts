// URN de un post de LinkedIn a partir del enlace que pega la persona (003, research R6). Sin URN no se puede comentar;
// sacarlo del enlace evita una consulta con costo. Solo se aceptan enlaces https de linkedin.com.
const URN = /^urn:li:(activity|share|ugcPost):(\d{5,25})$/;
const IN_PATH = /urn:li:(activity|share|ugcPost):(\d{5,25})/;
const IN_SLUG = /[-_](activity|ugcPost|share)-(\d{5,25})(?:-|$)/;

export function postUrnFromUrl(input: string): string | null {
  const raw = input.trim();
  const direct = URN.exec(raw);
  if (direct !== null) return `urn:li:${direct[1]}:${direct[2]}`;
  if (!URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (url.protocol !== "https:") return null;
  if (url.hostname !== "linkedin.com" && !url.hostname.endsWith(".linkedin.com")) return null;
  const path = decodeURIComponent(url.pathname);
  const m = IN_PATH.exec(path) ?? IN_SLUG.exec(path);
  return m === null ? null : `urn:li:${m[1]}:${m[2]}`;
}
