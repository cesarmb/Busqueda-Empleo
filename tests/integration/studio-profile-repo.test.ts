// 006, FR-003 y data-model.md: el perfil pegado y su reseña van cifrados, solo los lee su dueño y se borran.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import type { ProfileInput } from "../../src/domain/studio/profile-input.js";
import type { ProfileCriterionScore } from "../../src/domain/studio/profile-review.js";
import { createStudioProfilesRepo } from "../../src/storage/repositories/studio-profiles.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";
import { fixtureJson } from "../helpers/fixture.js";

const PROFILE = fixtureJson<ProfileInput>("studio-profile/profile-es.json");
const CRITERIA: ProfileCriterionScore[] = [
  { id: "headline", points: 5, missing: "Un resultado con número", why: "Es lo primero que se lee" },
];

function setup() {
  const db = freshDb();
  const clock = new FakeClock();
  const ids = new SequentialIdGenerator();
  const users = createUsersRepo(db, clock, ids);
  const ana = users.create({ email: "ana@b.mx", name: "Ana", role: "user" }).id;
  const beto = users.create({ email: "beto@b.mx", name: "Beto", role: "user" }).id;
  const repo = createStudioProfilesRepo(db, clock, createCipher(Buffer.alloc(32, 5), new FakeRandom()));
  return { db, clock, users, ana, beto, repo };
}

const review = (total: number) => ({
  profileHash: "h1",
  total,
  provider: "gemini" as const,
  criteria: CRITERIA,
});

describe("repositorio del perfil", () => {
  it("guarda el perfil cifrado y lo devuelve igual", () => {
    const { db, ana, repo } = setup();
    assert.equal(repo.getProfile(ana), undefined);
    repo.saveProfile(ana, PROFILE);
    assert.deepEqual(repo.getProfile(ana), PROFILE);
    const raw = String(db.prepare("SELECT data_enc FROM studio_profiles").get()?.data_enc);
    assert.ok(!raw.includes("Acme"), "el texto no va en claro");
  });

  it("la reseña nueva mueve el total anterior y borra las propuestas", () => {
    const { db, ana, repo } = setup();
    repo.saveReview(ana, review(40));
    repo.saveProposals(ana, [{ section: "headline", current: "Antes", text: "Después", humanScore: 80 }]);
    const first = repo.getReview(ana);
    assert.equal(first?.total, 40);
    assert.equal(first?.previousTotal, null);
    assert.equal(first?.proposals?.length, 1);
    assert.notEqual(first?.proposedAt, null);
    const raw = String(
      db.prepare("SELECT criteria_enc, proposals_enc FROM studio_profile_reviews").get()?.criteria_enc,
    );
    assert.ok(!raw.includes("Un resultado"), "los criterios van cifrados");

    repo.saveReview(ana, review(62));
    const second = repo.getReview(ana);
    assert.equal(second?.total, 62);
    assert.equal(second?.previousTotal, 40);
    assert.equal(second?.proposals, null);
    assert.equal(second?.proposedAt, null);
    assert.deepEqual(second?.criteria, CRITERIA);
    assert.equal(second?.provider, "gemini");
    assert.equal(second?.profileHash, "h1");
  });

  it("deleteAll borra perfil y reseña", () => {
    const { ana, repo } = setup();
    repo.saveProfile(ana, PROFILE);
    repo.saveReview(ana, review(40));
    repo.deleteAll(ana);
    assert.equal(repo.getProfile(ana), undefined);
    assert.equal(repo.getReview(ana), undefined);
  });

  it("una persona nunca lee lo de otra y el borrado definitivo de la cuenta los quita", () => {
    const { ana, beto, repo, users } = setup();
    repo.saveProfile(ana, PROFILE);
    repo.saveReview(ana, review(40));
    assert.equal(repo.getProfile(beto), undefined);
    assert.equal(repo.getReview(beto), undefined);
    repo.deleteAll(beto);
    assert.deepEqual(repo.getProfile(ana), PROFILE);
    users.wipe(ana, "erased:x");
    assert.equal(repo.getProfile(ana), undefined);
    assert.equal(repo.getReview(ana), undefined);
  });
});
