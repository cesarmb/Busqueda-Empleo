// Fase 0 del estudio (006, data-model.md): el perfil pegado y su última reseña, por persona. Todo el texto va cifrado
// (FR-003); en claro solo quedan números, fechas, el proveedor y la huella.
import type { Cipher } from "../../adapters/crypto.js";
import type { Clock } from "../../domain/ports.js";
import type { AiProvider } from "../../domain/ranking-provider.js";
import type { ProfileInput } from "../../domain/studio/profile-input.js";
import type {
  ProfileCriterionScore,
  ProfileProposal,
  ProfileReview,
} from "../../domain/studio/profile-review.js";
import type { Database } from "../db.js";

export interface NewReview {
  readonly profileHash: string;
  readonly total: number;
  readonly provider: AiProvider | "rules";
  readonly criteria: readonly ProfileCriterionScore[];
}

export interface StudioProfilesRepo {
  getProfile(userId: string): ProfileInput | undefined;
  saveProfile(userId: string, profile: ProfileInput): void;
  getReview(userId: string): ProfileReview | undefined;
  /** Reemplaza la reseña: el total anterior pasa a `previousTotal` y las propuestas se borran. */
  saveReview(userId: string, review: NewReview): void;
  saveProposals(userId: string, proposals: readonly ProfileProposal[]): void;
  deleteAll(userId: string): void;
}

export function createStudioProfilesRepo(db: Database, clock: Clock, cipher: Cipher): StudioProfilesRepo {
  const seal = (value: unknown) => Buffer.from(cipher.encrypt(JSON.stringify(value))).toString("base64");
  const open = <T>(value: unknown): T =>
    JSON.parse(cipher.decryptText(new Uint8Array(Buffer.from(String(value), "base64")))) as T;

  const profileOf = db.prepare("SELECT data_enc FROM studio_profiles WHERE user_id = ?");
  const upsertProfile = db.prepare(
    "INSERT INTO studio_profiles (user_id, data_enc, updated_at) VALUES (?, ?, ?) " +
      "ON CONFLICT(user_id) DO UPDATE SET data_enc = excluded.data_enc, updated_at = excluded.updated_at",
  );
  const reviewOf = db.prepare(
    "SELECT profile_hash, total, previous_total, provider, scored_at, criteria_enc, proposals_enc, proposed_at " +
      "FROM studio_profile_reviews WHERE user_id = ?",
  );
  const upsertReview = db.prepare(
    "INSERT INTO studio_profile_reviews (user_id, profile_hash, total, previous_total, provider, scored_at, criteria_enc) " +
      "VALUES (?, ?, ?, NULL, ?, ?, ?) " +
      "ON CONFLICT(user_id) DO UPDATE SET previous_total = studio_profile_reviews.total, " +
      "profile_hash = excluded.profile_hash, total = excluded.total, provider = excluded.provider, " +
      "scored_at = excluded.scored_at, criteria_enc = excluded.criteria_enc, proposals_enc = NULL, proposed_at = NULL",
  );
  const setProposals = db.prepare(
    "UPDATE studio_profile_reviews SET proposals_enc = ?, proposed_at = ? WHERE user_id = ?",
  );
  const deleteProfile = db.prepare("DELETE FROM studio_profiles WHERE user_id = ?");
  const deleteReview = db.prepare("DELETE FROM studio_profile_reviews WHERE user_id = ?");

  return {
    getProfile(userId) {
      const r = profileOf.get(userId);
      return r === undefined ? undefined : open<ProfileInput>(r.data_enc);
    },
    saveProfile(userId, profile) {
      upsertProfile.run(userId, seal(profile), clock.now().toISOString());
    },
    getReview(userId) {
      const r = reviewOf.get(userId);
      if (r === undefined) return undefined;
      return {
        profileHash: String(r.profile_hash),
        total: Number(r.total),
        previousTotal: r.previous_total === null ? null : Number(r.previous_total),
        provider: String(r.provider) as AiProvider | "rules",
        scoredAt: String(r.scored_at),
        criteria: open<ProfileCriterionScore[]>(r.criteria_enc),
        proposals: r.proposals_enc === null ? null : open<ProfileProposal[]>(r.proposals_enc),
        proposedAt: r.proposed_at === null ? null : String(r.proposed_at),
      };
    },
    saveReview(userId, review) {
      upsertReview.run(
        userId,
        review.profileHash,
        review.total,
        review.provider,
        clock.now().toISOString(),
        seal(review.criteria),
      );
    },
    saveProposals(userId, proposals) {
      setProposals.run(seal(proposals), clock.now().toISOString(), userId);
    },
    deleteAll(userId) {
      deleteProfile.run(userId);
      deleteReview.run(userId);
    },
  };
}
