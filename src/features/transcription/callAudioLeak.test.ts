import { describe, expect, it } from "vitest";
import { CallLeakDetector, correlation, levelDb } from "./callAudioLeak";

/** Fala em rajadas: 6 amostras com voz e 4 de silêncio, em dB. */
function speech(index: number) {
  return index % 10 < 6 ? -25 : -70;
}

describe("CallLeakDetector", () => {
  it("avisa uma única vez quando o microfone acompanha o som da chamada", () => {
    const detector = new CallLeakDetector(20);

    const warnings = Array.from({ length: 200 }, (_, index) => detector.push(speech(index) - 15, speech(index)));

    expect(warnings.filter(Boolean)).toHaveLength(1);
  });

  it("não avisa numa conversa em que médico e paciente se alternam", () => {
    const detector = new CallLeakDetector(20);

    const warnings = Array.from({ length: 200 }, (_, index) => detector.push(speech(index + 5), speech(index)));

    expect(warnings.some(Boolean)).toBe(false);
  });

  it("não avisa enquanto a chamada está em silêncio", () => {
    const detector = new CallLeakDetector(20);

    const warnings = Array.from({ length: 200 }, (_, index) => detector.push(speech(index), -80));

    expect(warnings.some(Boolean)).toBe(false);
  });
});

describe("correlation e levelDb", () => {
  it("mede se dois níveis andam juntos", () => {
    expect(correlation([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
    expect(correlation([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1);
    expect(correlation([1, 1, 1], [1, 2, 3])).toBe(0);
  });

  it("converte amostras em dB, com piso no silêncio", () => {
    expect(levelDb(new Float32Array(128))).toBe(-90);
    expect(levelDb(new Float32Array(128).fill(1))).toBeCloseTo(0);
  });
});
