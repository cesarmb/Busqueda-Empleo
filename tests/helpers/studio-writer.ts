// IA del estudio falsa para las pruebas de integración de la Fase 0 (006): cuenta las llamadas y responde lo que se
// le indique; por omisión todo falla como "unavailable".
import type { RankingProvider } from "../../src/domain/ranking-provider.js";
import type { StudioWriter } from "../../src/domain/studio/writer-port.js";

const unavailable = async () => ({ ok: false as const, error: "unavailable" as const });

export function fakeStudioWriter(overrides: Partial<StudioWriter> = {}): RankingProvider & StudioWriter {
  return {
    id: "gemini",
    validateKey: async () => true,
    rank: unavailable,
    draftPost: unavailable,
    nextQuestion: unavailable,
    draftComments: unavailable,
    draftReply: unavailable,
    classifyPeople: unavailable,
    scoreProfile: unavailable,
    proposeProfile: unavailable,
    ...overrides,
  };
}
