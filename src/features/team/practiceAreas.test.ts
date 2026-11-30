import { expect, test } from "vitest";
import {
  medicalPracticeAreas,
  parsePracticeAreas,
  remainingPracticeAreas,
  serializePracticeAreas,
} from "./practiceAreas";

test("a lista tem as 64 áreas de atuação da Resolução CFM nº 2.472/2026, sem repetição", () => {
  expect(medicalPracticeAreas).toHaveLength(64);
  expect(new Set(medicalPracticeAreas).size).toBe(64);
});

test("nenhuma área tem vírgula ou ponto e vírgula, os separadores do texto gravado", () => {
  expect(medicalPracticeAreas.filter((area) => /[,;]/.test(area))).toEqual([]);
});

test("gravar e ler de novo devolve as mesmas áreas, na mesma ordem", () => {
  const areas = ["Hepatologia", "Endoscopia digestiva", "Medicina do sono"];

  expect(serializePracticeAreas(areas)).toBe("Hepatologia, Endoscopia digestiva, Medicina do sono");
  expect(parsePracticeAreas(serializePracticeAreas(areas))).toEqual(areas);
});

test("texto livre antigo vira itens: grafia do CFM quando bate, o texto como está quando não", () => {
  expect(parsePracticeAreas(" endoscopia DIGESTIVA; Hepatologia,, Colonoscopia ,hepatologia")).toEqual([
    "Endoscopia digestiva",
    "Hepatologia",
    "Colonoscopia",
  ]);
  expect(parsePracticeAreas("ecografia vascular com Doppler")).toEqual([
    "Ecografia vascular com doppler",
  ]);
  expect(parsePracticeAreas("")).toEqual([]);
});

test("as opções para adicionar são as áreas da lista ainda não escolhidas", () => {
  const remaining = remainingPracticeAreas(["Hepatologia", "Colonoscopia"]);

  expect(remaining).toHaveLength(63);
  expect(remaining).not.toContain("Hepatologia");
});
