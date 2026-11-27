import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseMultipart } from "../../../src/web/multipart.js";
import { multipartBody } from "../../helpers/multipart.js";

describe("lector de multipart/form-data", () => {
  it("separa los campos de texto y el archivo, sin alterar sus bytes", () => {
    const data = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x0d, 0x0a, 0x00, 0xff, 0x2d, 0x2d]);
    const body = multipartBody(
      "XyZ",
      { _csrf: "tok", otro: "á é" },
      {
        name: "cv",
        filename: "Mi CV.pdf",
        type: "application/pdf",
        data,
      },
    );
    const parsed = parseMultipart(body, "multipart/form-data; boundary=XyZ");
    assert.equal(parsed?.fields.get("_csrf"), "tok");
    assert.equal(parsed?.fields.get("otro"), "á é");
    const file = parsed?.files.get("cv");
    assert.equal(file?.filename, "Mi CV.pdf");
    assert.equal(file?.contentType, "application/pdf");
    assert.deepEqual(file?.data, data);
  });

  it("acepta boundary entre comillas y devuelve null si no es multipart", () => {
    const body = multipartBody("a-b", { x: "1" });
    assert.equal(parseMultipart(body, 'multipart/form-data; boundary="a-b"')?.fields.get("x"), "1");
    assert.equal(parseMultipart(body, "application/json"), null);
    assert.equal(parseMultipart(body, "multipart/form-data"), null);
  });
});
