// Datos comunes de las pruebas de contrato de la Fase 0 (006, contracts/studio-writer-profile.md).
import type { ProfileInput } from "../../../src/domain/studio/profile-input.js";
import { scoreRequestFor } from "../../../src/domain/studio/profile-review.js";
import type { ProfileScoreRequest } from "../../../src/domain/studio/writer-port.js";
import { fixtureJson, fixtureText } from "../../helpers/fixture.js";

export const PROFILE = fixtureJson<ProfileInput>("studio-profile/profile-es.json");
export const SCORE_REQUEST: ProfileScoreRequest = scoreRequestFor(PROFILE);
export const VALID_SCORE = fixtureText("studio-profile/score-valid.json");
export const EXTRA_ID_SCORE = fixtureText("studio-profile/score-extra-id.json");
export const OUT_OF_RANGE_SCORE = fixtureText("studio-profile/score-out-of-range.json");
/** Un texto del perfil que nunca debe aparecer en el registro. */
export const PROFILE_SECRET = PROFILE.currentRole;

import { buildReview, proposableSections, validateScore } from "../../../src/domain/studio/profile-review.js";
import type { ProfileProposalRequest } from "../../../src/domain/studio/writer-port.js";

const scored = validateScore(VALID_SCORE);
if (!scored.ok) throw new Error(scored.reason);
export const PROPOSAL_REQUEST: ProfileProposalRequest = {
  target: PROFILE.target,
  sections: proposableSections(PROFILE, buildReview(PROFILE, scored.value).criteria),
  voice: null,
  stories: [],
};
export const VALID_PROPOSALS = fixtureText("studio-profile/proposals-valid.json");
export const NO_PROPOSALS = JSON.stringify({ proposals: [] });
