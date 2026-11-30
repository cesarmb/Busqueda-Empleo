// 003, constitución II: lo que responde Publora se valida antes de usarlo.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseCommentUrn,
  parseConnections,
  parseMetrics,
  parsePostGroupId,
  parsePostStatus,
} from "../../../src/validation/studio-publora.js";
import { fixtureText } from "../../helpers/fixture.js";

describe("respuestas de Publora", () => {
  it("cuentas: solo las de LinkedIn con su id y un nombre", () => {
    assert.deepEqual(
      parseConnections(fixtureText("publora/platform-connections.json")).map((a) => a.platformId),
      ["linkedin-Ab12Cd34", "linkedin-Zz99Yy88"],
    );
    const odd = JSON.stringify({
      connections: [{ platformId: "linkedin-1", username: "solo-usuario" }, { platformId: 7 }, "x"],
    });
    assert.deepEqual(parseConnections(odd), [
      { platformId: "linkedin-1", name: "solo-usuario", tokenStatus: "unknown" },
    ]);
    assert.deepEqual(parseConnections("no es json"), []);
  });

  it("id del grupo del post", () => {
    assert.equal(parsePostGroupId(fixtureText("publora/create-post.json")), "pg_001");
    assert.equal(parsePostGroupId('{"success":true}'), null);
    assert.equal(parsePostGroupId('{"postGroupId":""}'), null);
  });

  it("estado: un enlace que no es https se descarta", () => {
    const published = JSON.parse(fixtureText("publora/get-post-published.json"));
    published.posts[0].permalink = "javascript:alert(1)";
    assert.equal(parsePostStatus(JSON.stringify(published))?.permalink, null);
    assert.equal(
      parsePostStatus(JSON.stringify({ ...published, status: "partially_published" }))?.state,
      "published",
    );
    assert.equal(parsePostStatus('{"status":"rarísimo"}'), null);
    assert.equal(parsePostStatus("[]"), null);
  });

  it("URN del comentario publicado y métricas, que pueden faltar", () => {
    assert.match(parseCommentUrn(fixtureText("publora/linkedin-comment.json")) ?? "", /^urn:li:comment:/);
    assert.equal(parseCommentUrn('{"comment":{}}'), null);
    assert.deepEqual(parseMetrics('{"metrics":null}'), {
      impressions: null,
      membersReached: null,
      reactions: null,
      comments: null,
      reshares: null,
    });
    assert.equal(parseMetrics('{"metrics":{"IMPRESSION":-3,"REACTION":"x"}}').impressions, null);
  });
});
