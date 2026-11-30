/**
 * Percebe quando o microfone do médico capta o som da chamada (alto-falante sem fone de ouvido): o
 * nível do microfone passa a acompanhar o da chamada. Numa conversa normal os dois se alternam e a
 * correlação fica baixa. Avalia janelas sobrepostas pela metade e avisa uma vez só, depois de duas
 * janelas seguidas com vazamento, para não reagir a uma fala simultânea.
 */
export class CallLeakDetector {
  private mic: number[] = [];
  private call: number[] = [];
  private strikes = 0;
  private reported = false;

  constructor(
    private readonly windowSize = 100,
    private readonly speakingDb = -45,
  ) {}

  /** Recebe o nível em dB dos dois canais; devolve `true` uma única vez, quando há vazamento. */
  push(micDb: number, callDb: number): boolean {
    if (this.reported) return false;
    this.mic.push(micDb);
    this.call.push(callDb);
    if (this.mic.length < this.windowSize) return false;
    const callActive = this.call.filter((db) => db > this.speakingDb).length / this.windowSize;
    const leaking = callActive >= 0.25 && correlation(this.mic, this.call) > 0.5;
    this.strikes = leaking ? this.strikes + 1 : 0;
    const half = Math.floor(this.windowSize / 2);
    this.mic = this.mic.slice(half);
    this.call = this.call.slice(half);
    if (this.strikes < 2) return false;
    this.reported = true;
    return true;
  }
}

/** Correlação de Pearson; 0 quando uma das séries não varia. */
export function correlation(a: readonly number[], b: readonly number[]) {
  const length = Math.min(a.length, b.length);
  if (length === 0) return 0;
  let meanA = 0;
  let meanB = 0;
  for (let index = 0; index < length; index += 1) { meanA += a[index]; meanB += b[index]; }
  meanA /= length;
  meanB /= length;
  let numerator = 0;
  let varianceA = 0;
  let varianceB = 0;
  for (let index = 0; index < length; index += 1) {
    const da = a[index] - meanA;
    const db = b[index] - meanB;
    numerator += da * db;
    varianceA += da * da;
    varianceB += db * db;
  }
  return varianceA && varianceB ? numerator / Math.sqrt(varianceA * varianceB) : 0;
}

/** Nível RMS em dB de um bloco de amostras (-90 no silêncio digital). */
export function levelDb(samples: Float32Array) {
  let sum = 0;
  for (let index = 0; index < samples.length; index += 1) sum += samples[index] * samples[index];
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  return Math.max(-90, 20 * Math.log10(rms + 1e-9));
}
