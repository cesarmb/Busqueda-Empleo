// 003, research R6: el URN de un post sale del enlace que pega la persona, sin gastar una consulta.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { postUrnFromUrl } from "../../../../src/domain/studio/linkedin-url.js";

describe("URN de un post de LinkedIn", () => {
  it("lo saca de los enlaces comunes", () => {
    for (const [input, urn] of [
      [
        "https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000555/",
        "urn:li:activity:7300000000000000555",
      ],
      [
        "https://www.linkedin.com/posts/ana-ejemplo_migracion-activity-7300000000000000555-AbCd?utm_source=share",
        "urn:li:activity:7300000000000000555",
      ],
      [
        "https://linkedin.com/posts/ana_x-ugcPost-7300000000000000777-Zz",
        "urn:li:ugcPost:7300000000000000777",
      ],
      [
        "https://www.linkedin.com/feed/update/urn:li:share:7300000000000000001",
        "urn:li:share:7300000000000000001",
      ],
      [
        "https://www.linkedin.com/posts/ana-ejemplo_activity-7300000000000000555-AbCd",
        "urn:li:activity:7300000000000000555",
      ],
      ["urn:li:share:7300000000000000001", "urn:li:share:7300000000000000001"],
      ["  urn:li:ugcPost:7300000000000000777 ", "urn:li:ugcPost:7300000000000000777"],
      [
        "https://www.linkedin.com/feed/update/urn%3Ali%3Aactivity%3A7300000000000000555",
        "urn:li:activity:7300000000000000555",
      ],
    ] as const)
      assert.equal(postUrnFromUrl(input), urn, input);
  });

  it("rechaza lo que no es un post de LinkedIn", () => {
    for (const input of [
      "",
      "https://www.linkedin.com/in/ana-ejemplo",
      "https://evil.example/posts/x-activity-7300000000000000555-a",
      "https://linkedin.com.evil.example/feed/update/urn:li:activity:7300000000000000555",
      "http://www.linkedin.com/feed/update/urn:li:activity:7300000000000000555",
      "javascript:alert(1)",
      "urn:li:activity:abc",
    ])
      assert.equal(postUrnFromUrl(input), null, input);
  });
});
