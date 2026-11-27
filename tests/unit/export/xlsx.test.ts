import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildXlsx, crc32, xlsxFileName } from "../../../src/export/xlsx.js";
import { readZip } from "../../helpers/zip.js";

const TRICKY = 'Coma, "comillas" y\nsalto — ñandú & <etiqueta>';

describe("escritor XLSX", () => {
  it("genera un ZIP legible con las partes de un libro de Excel", () => {
    const files = readZip(buildXlsx(["Puesto"], [["Java"]]));
    for (const name of [
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/workbook.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/worksheets/sheet1.xml",
    ]) {
      assert.ok(files.has(name), name);
    }
    assert.match(files.get("xl/workbook.xml") ?? "", /<sheet name="Resultados" sheetId="1" r:id="rId1"\/>/);
  });

  it("pone los encabezados en negrita y conserva comas, comillas, saltos de línea y acentos", () => {
    const sheet =
      readZip(buildXlsx(["Puesto", "Por qué"], [[TRICKY, "ok"]])).get("xl/worksheets/sheet1.xml") ?? "";
    assert.match(sheet, /<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Puesto<\/t><\/is><\/c>/);
    assert.ok(
      sheet.includes(
        '<t xml:space="preserve">Coma, &quot;comillas&quot; y\nsalto — ñandú &amp; &lt;etiqueta&gt;</t>',
      ),
    );
    const styles = readZip(buildXlsx(["a"], [])).get("xl/styles.xml") ?? "";
    assert.match(styles, /<b\/>/);
  });

  it("escribe los números como números", () => {
    const sheet = readZip(buildXlsx(["Ranking", "Puesto", "Puntaje (0-100)"], [[1, "Java", 91]])).get(
      "xl/worksheets/sheet1.xml",
    );
    assert.match(sheet ?? "", /<c r="A2"><v>1<\/v><\/c>/);
    assert.match(sheet ?? "", /<c r="C2"><v>91<\/v><\/c>/);
  });

  it("quita caracteres de control que XML no admite", () => {
    const sheet = readZip(buildXlsx(["a"], [["x\u0001y\u0008z"]])).get("xl/worksheets/sheet1.xml") ?? "";
    assert.ok(sheet.includes(">xyz</t>"));
  });

  it("calcula el CRC32 estándar", () => {
    assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
  });

  it("nombra el archivo vacantes-{temas}-{AAAA-MM-DD}.xlsx sin acentos", () => {
    assert.equal(
      xlsxFileName(["Java", "Inteligencia Artificial"], "2026-11-27"),
      "vacantes-java-inteligencia-artificial-2026-11-27.xlsx",
    );
    assert.equal(xlsxFileName(["C#", "Diseño"], "2026-11-27"), "vacantes-c-diseno-2026-11-27.xlsx");
  });
});
