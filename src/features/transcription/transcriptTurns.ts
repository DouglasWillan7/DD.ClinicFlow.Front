import type { TranscriptSpeakerRole } from "../../api/types";

/**
 * A transcrição chega picotada: o provedor fecha um trecho a cada pausa curta, e uma frase vira
 * duas a quatro linhas, cada uma com nome e horário. Para a leitura, falas seguidas da mesma pessoa
 * com pausa curta formam um bloco só. Cada trecho continua sendo um item, porque é ele que a
 * evidência de um ponto importante aponta.
 */
export interface TurnItem {
  id: string;
  providerStreamNumber: number;
  providerSpeakerTag: number | null;
  speakerRole: TranscriptSpeakerRole;
  startTimeMs: number;
  endTimeMs: number;
}

export interface TranscriptTurn<T extends TurnItem> {
  key: string;
  role: TranscriptSpeakerRole;
  streamNumber: number;
  speakerTag: number | null;
  startTimeMs: number;
  items: T[];
}

/** Pausa máxima entre duas falas da mesma pessoa para continuarem no mesmo bloco. */
export const turnGapMs = 2_000;

/** Junta, na ordem recebida, falas seguidas da mesma voz separadas por até `maxGapMs`. */
export function groupTranscriptTurns<T extends TurnItem>(items: readonly T[], maxGapMs = turnGapMs): TranscriptTurn<T>[] {
  const turns: TranscriptTurn<T>[] = [];
  for (const item of items) {
    const turn = turns.at(-1);
    const previous = turn?.items.at(-1);
    if (turn && previous && sameVoice(previous, item) && item.startTimeMs - previous.endTimeMs <= maxGapMs) {
      turn.items.push(item);
      continue;
    }
    turns.push({
      key: item.id,
      role: item.speakerRole,
      streamNumber: item.providerStreamNumber,
      speakerTag: item.providerSpeakerTag,
      startTimeMs: item.startTimeMs,
      items: [item],
    });
  }
  return turns;
}

/**
 * Médico e paciente identificados se juntam pelo papel. Voz ainda não identificada só se junta com
 * a mesma voz do mesmo bloco de gravação; trecho sem voz nenhuma fica sozinho, porque pode ser
 * qualquer pessoa.
 */
function sameVoice(left: TurnItem, right: TurnItem) {
  if (left.speakerRole !== "Unknown" || right.speakerRole !== "Unknown") return left.speakerRole === right.speakerRole;
  return left.providerSpeakerTag !== null &&
    left.providerSpeakerTag === right.providerSpeakerTag &&
    left.providerStreamNumber === right.providerStreamNumber;
}
