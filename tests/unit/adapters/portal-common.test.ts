import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyHttpFailure,
  htmlToText,
  slugify,
  topicMatches,
} from "../../../src/adapters/portals/common.js";
import { fixture, response } from "../../helpers/fakes.js";

describe("utilidades comunes de portales", () => {
  it("detecta bloqueo por 403, captcha o verificación de Cloudflare", () => {
    assert.deepEqual(classifyHttpFailure(response(403, "Forbidden")), { kind: "blocked" });
    assert.deepEqual(classifyHttpFailure(response(503, fixture("occ/cloudflare-challenge.html"))), {
      kind: "blocked",
    });
    assert.deepEqual(classifyHttpFailure(response(200, fixture("occ/cloudflare-challenge.html"))), {
      kind: "blocked",
    });
    assert.deepEqual(classifyHttpFailure(response(200, "<p>Solo personas reales</p>")), { kind: "blocked" });
    assert.deepEqual(classifyHttpFailure(response(200, "<div class='g-recaptcha'></div>")), {
      kind: "blocked",
    });
  });

  it("429 es rate_limited y 5xx es unknown", () => {
    assert.deepEqual(classifyHttpFailure(response(429)), { kind: "rate_limited" });
    assert.equal(classifyHttpFailure(response(500))?.kind, "unknown");
  });

  it("una página normal no es falla", () => {
    assert.equal(classifyHttpFailure(response(200, fixture("occ/listing-java-cdmx.html"))), null);
  });

  it("slugify quita acentos y usa guiones", () => {
    assert.equal(slugify("Inteligencia Artificial"), "inteligencia-artificial");
    assert.equal(slugify("Ciudad de México"), "ciudad-de-mexico");
    assert.equal(slugify("C#  .NET"), "c-net");
  });

  it("htmlToText quita etiquetas y decodifica entidades", () => {
    assert.equal(
      htmlToText("<p>Java &amp; <b>Spring</b></p><ul><li>Docker</li></ul>"),
      "Java & Spring Docker",
    );
  });

  it("topicMatches usa sinónimos para java e IA y palabra completa para otros", () => {
    assert.equal(topicMatches("java", "Backend con Spring Boot"), true);
    assert.equal(topicMatches("java", "Desarrollador JavaScript"), false);
    assert.equal(topicMatches("IA", "Líder de Inteligencia Artificial"), true);
    assert.equal(topicMatches("IA", "AI Engineer"), true);
    assert.equal(topicMatches("IA", "Asistente de mercadotecnia"), false);
    assert.equal(topicMatches("python", "Senior Software Engineer Python"), true);
    assert.equal(topicMatches("go", "Golang developer"), false);
  });
});
