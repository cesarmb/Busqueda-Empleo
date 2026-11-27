import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { html, raw } from "../../../src/web/views/html.js";

describe("plantillas html", () => {
  it("escapa los caracteres especiales en valores interpolados", () => {
    const valor = `<script>alert("x")</script> & 'y'`;
    assert.equal(
      html`<p>${valor}</p>`.toString(),
      "<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;</p>",
    );
  });

  it("no escapa fragmentos producidos por la propia etiqueta", () => {
    const item = html`<li>${"a<b"}</li>`;
    assert.equal(html`<ul>${item}</ul>`.toString(), "<ul><li>a&lt;b</li></ul>");
  });

  it("une listas de fragmentos y escapa listas de texto", () => {
    const items = ["<1>", "2"].map((x) => html`<li>${x}</li>`);
    assert.equal(html`<ul>${items}</ul>`.toString(), "<ul><li>&lt;1&gt;</li><li>2</li></ul>");
    assert.equal(html`${["<a>", "b"]}`.toString(), "&lt;a&gt;b");
  });

  it("omite null, undefined y false; convierte números", () => {
    assert.equal(html`${null}${undefined}${false}${42}`.toString(), "42");
  });

  it("raw solo acepta texto marcado explícitamente como seguro", () => {
    assert.equal(html`${raw("<b>ok</b>")}`.toString(), "<b>ok</b>");
  });

  it("un objeto que imita un fragmento no se trata como seguro", () => {
    const falso = { __html: "<script>", toString: () => "<script>" };
    assert.equal(html`${falso as unknown as string}`.toString(), "&lt;script&gt;");
  });
});
