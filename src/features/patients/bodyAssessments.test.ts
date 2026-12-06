import { describe, expect, it } from "vitest";
import { assessment } from "./assessmentTestData";
import { latestAssessment, latestValue, measurementValue } from "./bodyAssessments";

describe("latestAssessment", () => {
  it("escolhe a data mais recente mesmo fora de ordem", () => {
    const list = [
      assessment("2025-11-12", [["Braco", 37]]),
      assessment("2026-01-21", [["Braco", 38]]),
      assessment("2025-09-03", [["Braco", 36]]),
    ];

    expect(latestAssessment(list)?.assessedOn).toBe("2026-01-21");
  });

  it("devolve null sem avaliações", () => {
    expect(latestAssessment([])).toBeNull();
  });
});

describe("measurementValue", () => {
  it("lê o parâmetro pedido e ignora os demais", () => {
    const current = assessment("2026-01-21", [
      ["Braco", 38],
      ["Cintura", 84.5],
    ]);

    expect(measurementValue(current, "Cintura")).toBe(84.5);
    expect(measurementValue(current, "Coxa")).toBeNull();
    expect(measurementValue(null, "Braco")).toBeNull();
  });
});

describe("latestValue", () => {
  it("devolve o valor mais recente do parâmetro, pulando as avaliações que não o mediram", () => {
    const list = [
      assessment("2026-01-21", [["Peso", 84.1]]),
      assessment("2025-11-12", [["Peso", 84.9], ["Altura", 178]]),
      assessment("2025-09-03", [["Altura", 177]]),
    ];

    expect(latestValue(list, "Altura")).toBe(178);
    expect(latestValue(list, "Coxa")).toBeNull();
    expect(latestValue(list, null)).toBeNull();
  });
});
