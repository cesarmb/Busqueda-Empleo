// Lector mínimo de multipart/form-data para la subida del CV (sin dependencias, principio III).

export interface UploadedFile {
  readonly filename: string;
  readonly contentType: string;
  readonly data: Uint8Array;
}

export interface MultipartForm {
  readonly fields: URLSearchParams;
  readonly files: ReadonlyMap<string, UploadedFile>;
}

function boundaryOf(contentType: string): string | null {
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) return null;
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  return match?.[1] ?? match?.[2] ?? null;
}

/** Devuelve null si el cuerpo no es multipart/form-data con boundary. */
export function parseMultipart(body: Uint8Array, contentType: string): MultipartForm | null {
  const boundary = boundaryOf(contentType);
  if (boundary === null) return null;
  const buffer = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  const delimiter = Buffer.from(`--${boundary}`);
  const fields = new URLSearchParams();
  const files = new Map<string, UploadedFile>();

  let start = buffer.indexOf(delimiter);
  while (start !== -1) {
    const partStart = start + delimiter.length;
    if (buffer.subarray(partStart, partStart + 2).toString() === "--") break;
    const next = buffer.indexOf(delimiter, partStart);
    if (next === -1) break;
    // Cada parte va entre "\r\n" tras el delimitador y "\r\n" antes del siguiente.
    const part = buffer.subarray(partStart + 2, next - 2);
    const headerEnd = part.indexOf("\r\n\r\n");
    if (headerEnd !== -1) {
      const headers = part.subarray(0, headerEnd).toString("utf8");
      const content = part.subarray(headerEnd + 4);
      const name = /name="([^"]*)"/i.exec(headers)?.[1];
      const filename = /filename="([^"]*)"/i.exec(headers)?.[1];
      if (name !== undefined && filename !== undefined) {
        files.set(name, {
          filename,
          contentType: /content-type:\s*([^\r\n]+)/i.exec(headers)?.[1]?.trim() ?? "application/octet-stream",
          data: new Uint8Array(content),
        });
      } else if (name !== undefined) {
        fields.append(name, content.toString("utf8"));
      }
    }
    start = next;
  }
  return { fields, files };
}
