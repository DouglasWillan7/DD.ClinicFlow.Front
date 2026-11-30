import { describe, expect, it } from "vitest";
import type { TranscriptSpeakerRole } from "../../api/types";
import { groupTranscriptTurns } from "./transcriptTurns";

function fala(id: string, role: TranscriptSpeakerRole, startTimeMs: number, endTimeMs: number, speakerTag: number | null = 0, stream = 1) {
  return { id, speakerRole: role, startTimeMs, endTimeMs, providerSpeakerTag: speakerTag, providerStreamNumber: stream };
}

describe("groupTranscriptTurns", () => {
  it("junta as falas seguidas da mesma pessoa com pausa curta", () => {
    // A frase do médico que, no primeiro teste em produção, saiu em quatro linhas.
    const turns = groupTranscriptTurns([
      fala("a", "Doctor", 73_200, 75_120),
      fala("b", "Doctor", 76_060, 80_380),
      fala("c", "Doctor", 81_060, 82_740),
      fala("d", "Doctor", 83_760, 86_240),
    ]);

    expect(turns).toHaveLength(1);
    expect(turns[0].items.map((item) => item.id)).toEqual(["a", "b", "c", "d"]);
    expect(turns[0].startTimeMs).toBe(73_200);
  });

  it("abre outro bloco quando a pessoa muda ou a pausa passa de 2 segundos", () => {
    const turns = groupTranscriptTurns([
      fala("a", "Patient", 0, 1_000, 1),
      fala("b", "Doctor", 1_200, 2_000, 0),
      fala("c", "Doctor", 4_500, 5_000, 0),
    ]);

    expect(turns.map((turn) => turn.items.map((item) => item.id))).toEqual([["a"], ["b"], ["c"]]);
  });

  it("fala sobreposta de outra pessoa separa os blocos na ordem em que começaram", () => {
    const turns = groupTranscriptTurns([
      fala("a", "Doctor", 22_630, 25_590, 0),
      fala("b", "Patient", 24_750, 28_670, 1),
      fala("c", "Doctor", 26_240, 27_280, 0),
    ]);

    expect(turns.map((turn) => turn.role)).toEqual(["Doctor", "Patient", "Doctor"]);
  });

  it("voz não identificada só se junta com a mesma voz do mesmo bloco de gravação", () => {
    const turns = groupTranscriptTurns([
      fala("a", "Unknown", 0, 1_000, 0, 1),
      fala("b", "Unknown", 1_500, 2_000, 0, 1),
      fala("c", "Unknown", 2_200, 3_000, 1, 1),
      fala("d", "Unknown", 3_200, 4_000, 1, 2),
      fala("e", "Unknown", 4_200, 5_000, null),
      fala("f", "Unknown", 5_200, 6_000, null),
    ]);

    expect(turns.map((turn) => turn.items.map((item) => item.id))).toEqual([["a", "b"], ["c"], ["d"], ["e"], ["f"]]);
  });
});
