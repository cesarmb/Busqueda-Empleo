// 003, contracts/publishing-and-reading.md (LinkedInReader) y research R8: los actores de Apify que leen LinkedIn sin
// cookies. El token va en el encabezado (lo prueba tests/contract/apify.test.ts); aquí, actor, entrada y salida.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ApifyClient, ApifyRun } from "../../src/adapters/apify.js";
import { createApifyLinkedInReader } from "../../src/adapters/apify-linkedin.js";
import { fixtureJson } from "../helpers/fixture.js";

interface Call {
  readonly token: string;
  readonly actor: string;
  readonly input: Record<string, unknown>;
  readonly maxItems: number;
}

function fakeApify(run: ApifyRun | ((actor: string, input: Record<string, unknown>) => ApifyRun)) {
  const calls: Call[] = [];
  const client: ApifyClient = {
    validateToken: async () => true,
    runActor: async (token, actor, input, opts) => {
      calls.push({ token, actor, input, maxItems: opts.maxItems });
      return typeof run === "function" ? run(actor, input) : run;
    },
  };
  return { reader: createApifyLinkedInReader(client), calls };
}

const items = (path: string): ApifyRun => ({
  ok: true,
  items: fixtureJson<Record<string, unknown>[]>(`apify-linkedin/${path}`),
});
const signal = () => new AbortController().signal;

describe("lector de LinkedIn con Apify", () => {
  it("un post: texto, autor, URN y números, con el actor de detalle", async () => {
    const { reader, calls } = fakeApify(items("post-detail.json"));
    const url = "https://www.linkedin.com/posts/ana-ejemplo_activity-7300000000000000555-AbCd";
    const out = await reader.post("apify_tok", url, signal());
    assert.deepEqual(out, {
      ok: true,
      value: {
        text: "Hoy migramos el último servicio a la nube. Tres lecciones.",
        authorName: "Ana Ejemplo",
        postUrn: "urn:li:activity:7300000000000000555",
        reactions: 120,
        comments: 14,
        reshares: 5,
      },
    });
    assert.deepEqual(calls[0], {
      token: "apify_tok",
      actor: "apimaestro/linkedin-post-detail",
      input: { post_urls: [url] },
      maxItems: 1,
    });
  });

  it("un post privado o borrado (sin texto ni autor) es not_found", async () => {
    const { reader } = fakeApify({ ok: true, items: [{ post: {}, author: {}, stats: {} }] });
    assert.deepEqual(await reader.post("t", "https://www.linkedin.com/posts/x", signal()), {
      ok: false,
      error: "not_found",
    });
    const empty = fakeApify({ ok: true, items: [] });
    assert.deepEqual(await empty.reader.post("t", "https://www.linkedin.com/posts/x", signal()), {
      ok: false,
      error: "not_found",
    });
  });

  it("posts recientes de una cuenta: hasta 10, con su URN", async () => {
    const { reader, calls } = fakeApify(items("profile-posts.json"));
    const out = await reader.recentPosts("t", "https://www.linkedin.com/in/ana-ejemplo", 25, signal());
    assert.equal(calls[0]?.actor, "apimaestro/linkedin-profile-posts");
    assert.equal(calls[0]?.maxItems, 10, "se limita a 10");
    assert.deepEqual(calls[0]?.input, { username: "https://www.linkedin.com/in/ana-ejemplo", limit: 10 });
    assert.deepEqual(out.ok ? out.value.map((p) => [p.postUrn, p.postedAt]) : [], [
      ["urn:li:activity:7300000000000000555", "2026-11-30T10:00:00.000Z"],
      ["urn:li:activity:7300000000000000444", "2026-11-27T09:00:00.000Z"],
    ]);
  });

  it("comentarios de un post propio: sin el resumen del actor, con el URN de cada comentario", async () => {
    const { reader, calls } = fakeApify(items("post-comments.json"));
    const out = await reader.comments("t", "urn:li:activity:7300000000000000555", 300, signal());
    assert.equal(calls[0]?.actor, "apimaestro/linkedin-post-comments-replies-engagements-scraper-no-cookies");
    assert.deepEqual(calls[0]?.input, {
      postIds: ["7300000000000000555"],
      limit: 100,
      sortOrder: "most relevant",
    });
    assert.ok(out.ok);
    assert.deepEqual(
      out.value.map((c) => [c.commentUrn, c.authorName, c.hasReplies, c.commentedAt]),
      [
        [
          "urn:li:comment:(urn:li:activity:7300000000000000555,7300000000000000777)",
          "Luis Ejemplo",
          false,
          "2026-12-01T16:00:00.000Z",
        ],
        [
          "urn:li:comment:(urn:li:activity:7300000000000000555,7300000000000000778)",
          "Marta Ejemplo",
          true,
          "2026-12-01T17:00:00.000Z",
        ],
      ],
    );
  });

  it("descarta lo que no tiene la forma esperada y mapea los errores del actor", async () => {
    const odd = fakeApify({ ok: true, items: [{ comment_id: 5 }, { text: "sin id" }] });
    assert.deepEqual(await odd.reader.comments("t", "urn:li:activity:1", 10, signal()), {
      ok: true,
      value: [],
    });
    for (const [error, expected] of [
      ["expired", "expired"],
      ["failed", "failed"],
      ["unavailable", "unavailable"],
      ["cancelled", "unavailable"],
    ] as const) {
      const { reader } = fakeApify({ ok: false, error });
      assert.deepEqual(await reader.comments("t", "urn:li:activity:1", 10, signal()), {
        ok: false,
        error: expected,
      });
    }
  });

  it("un URN que no es de LinkedIn no gasta una corrida", async () => {
    const { reader, calls } = fakeApify(items("post-comments.json"));
    assert.deepEqual(await reader.comments("t", "no-es-urn", 10, signal()), {
      ok: false,
      error: "not_found",
    });
    assert.equal(calls.length, 0);
  });

  it("quién interactuó: una corrida por tipo, hasta 50, y quien reaccionó y comentó se junta en both", async () => {
    const { reader, calls } = fakeApify((_actor, input) =>
      input.type === "likers" ? items("engagers-likers.json") : items("engagers-commenters.json"),
    );
    const url = "https://www.linkedin.com/feed/update/urn:li:share:1/";
    const out = await reader.engagers("t", url, 80, signal());
    assert.deepEqual(
      calls.map((c) => [c.actor, c.input, c.maxItems]),
      [
        [
          "scraping_solutions/linkedin-posts-engagers-likers-and-commenters-no-cookies",
          { urls: [url], resultsLimit: 50, type: "likers" },
          50,
        ],
        [
          "scraping_solutions/linkedin-posts-engagers-likers-and-commenters-no-cookies",
          { urls: [url], resultsLimit: 50, type: "commenters" },
          50,
        ],
      ],
    );
    assert.ok(out.ok);
    assert.deepEqual(
      out.value.map((e) => [e.name, e.kind]),
      [
        ["Marta Ejemplo", "both"],
        ["Pedro Ejemplo", "liker"],
        ["Luis Ejemplo", "commenter"],
      ],
    );
    assert.equal(out.value[0]?.profileUrl, "https://www.linkedin.com/in/marta-ejemplo");
  });

  it("si falla una de las dos corridas, no se devuelve una lista a medias", async () => {
    const { reader } = fakeApify((_actor, input) =>
      input.type === "likers" ? items("engagers-likers.json") : { ok: false, error: "unavailable" },
    );
    assert.deepEqual(
      await reader.engagers("t", "https://www.linkedin.com/feed/update/urn:li:share:1/", 50, signal()),
      {
        ok: false,
        error: "unavailable",
      },
    );
  });
});
