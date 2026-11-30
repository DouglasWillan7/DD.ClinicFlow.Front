import { expect, test } from "vitest";
import type { ConsultationImportantPoint } from "../../transcription/importantPoints";
import { groupConsultationPoints } from "./consultationPoints";

function point(id: string, category: string): ConsultationImportantPoint {
  return {
    id,
    category: category as ConsultationImportantPoint["category"],
    generatedText: id,
    reviewedText: null,
    displayText: id,
    status: "Saved",
    version: 1,
    firstEvidenceStartTimeMs: 0,
    evidence: [],
  };
}

test("junta os pontos por tema na ordem de leitura, mantendo a ordem da conversa dentro do tema", () => {
  const groups = groupConsultationPoints([
    point("sono", "Symptom"),
    point("alimentação", "Habit"),
    point("sedentarismo", "Habit"),
    point("atividade física", "Guidance"),
    point("remédio a", "Medication"),
    point("remédio b", "Medication"),
    point("receitas", "Conduct"),
    point("alergia", "Alert"),
  ]);

  expect(groups.map((group) => [group.category, group.points.map((item) => item.id)])).toEqual([
    ["Alert", ["alergia"]],
    ["Symptom", ["sono"]],
    ["Medication", ["remédio a", "remédio b"]],
    ["Conduct", ["receitas"]],
    ["Habit", ["alimentação", "sedentarismo"]],
    ["Guidance", ["atividade física"]],
  ]);
});

test("tema que a web não conhece vai para o fim, na ordem em que apareceu", () => {
  const groups = groupConsultationPoints([
    point("novo 1", "Vaccine"),
    point("sintoma", "Symptom"),
    point("outro", "Allergy"),
    point("novo 2", "Vaccine"),
  ]);

  expect(groups.map((group) => group.category)).toEqual(["Symptom", "Vaccine", "Allergy"]);
  expect(groups[1].points.map((item) => item.id)).toEqual(["novo 1", "novo 2"]);
  expect(groupConsultationPoints([])).toEqual([]);
});
