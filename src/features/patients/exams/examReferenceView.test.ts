import { expect, test } from "vitest";
import type { ExamReferenceOption } from "../../../api/types";
import {
  examReferenceNoticeKind,
  examReferenceView,
  examResultStateLabel,
  pendingReferenceSentence,
  referenceOptionsToggleLabel,
  unclassifiedLabel,
} from "./examReferenceView";

function option(overrides: Partial<ExamReferenceOption>): ExamReferenceOption {
  return { group: null, label: null, rangeText: "1 a 2", applied: false, relevant: false, ...overrides };
}

const psa: ExamReferenceOption[] = [
  option({ group: "Homens", label: "Até 60 anos", rangeText: "Inferior a 2,50 ng/mL", applied: true }),
  option({ group: "Homens", label: "Acima de 60 anos", rangeText: "Inferior a 4,00 ng/mL" }),
  option({ label: "Mulheres", rangeText: "Não detectável" }),
];

test("faixa aplicada mostra só a faixa e o critério, com as demais agrupadas pelo cabeçalho do laudo", () => {
  const view = examReferenceView({
    referenceText: "Inferior a 2,50 ng/mL",
    referenceCriterion: "Homens, até 60 anos",
    referenceSelection: "aplicada",
    referenceOptions: psa,
  });

  expect(view.mainText).toBe("Inferior a 2,50 ng/mL");
  expect(view.criterion).toBe("Homens, até 60 anos");
  expect(view.pendingLabel).toBeNull();
  expect(view.inlineOptions).toEqual([]);
  expect(view.groups.map((group) => [group.title, group.options.length])).toEqual([["Homens", 2], [null, 1]]);
});

test.each([
  ["condicional", "Depende de condição clínica"],
  ["divergente", "Faixa por sexo e idade não aplicada"],
  ["sem-contexto", "Faltam dados para escolher a faixa"],
  ["indefinida", "Faixa não escolhida"],
] as const)("sem faixa aplicada, %s explica o motivo em vez de mostrar a tabela", (selection, label) => {
  const view = examReferenceView({ referenceText: null, referenceSelection: selection, referenceOptions: psa });

  expect(view.mainText).toBeNull();
  expect(view.pendingLabel).toBe(label);
});

test("até três faixas que servem ao paciente ficam à vista; acima disso, só na lista", () => {
  const fasting = [
    option({ group: "Adultos acima de 20 anos", label: "Com jejum", rangeText: "Inferior a 150 mg/dL", relevant: true }),
    option({ group: "Adultos acima de 20 anos", label: "Sem jejum", rangeText: "Inferior a 175 mg/dL", relevant: true }),
    option({ group: "0 a 9 anos", label: "Com jejum", rangeText: "Inferior a 75 mg/dL" }),
  ];
  const risk = ["Baixo", "Intermediário", "Alto", "Muito alto"].map((label) =>
    option({ group: "Categoria de risco", label, relevant: true }));

  expect(examReferenceView({ referenceSelection: "condicional", referenceOptions: fasting }).inlineOptions)
    .toEqual(fasting.slice(0, 2));
  expect(examReferenceView({ referenceSelection: "condicional", referenceOptions: risk }).inlineOptions).toEqual([]);
});

test("exame anterior às faixas por linha continua mostrando o texto que tinha", () => {
  const view = examReferenceView({ referenceText: "  70 a 99 mg/dL " });

  expect(view.mainText).toBe("70 a 99 mg/dL");
  expect(view.criterion).toBeNull();
  expect(view.options).toEqual([]);
});

test("seleção que a web não conhece não vira rótulo", () => {
  const view = examReferenceView({
    referenceSelection: "NovoEstado" as never,
    referenceOptions: psa,
  });

  expect(view.pendingLabel).toBeNull();
});

test("resultado sem classificação diz se o laudo trouxe referência", () => {
  expect(unclassifiedLabel({ referenceText: null, referenceOptions: [] })).toBe("Sem referência");
  expect(unclassifiedLabel({ referenceText: "70 a 99" })).toBe("Sem classificação");
  expect(unclassifiedLabel({ referenceText: null, referenceOptions: psa })).toBe("Sem classificação");
  expect(examResultStateLabel("indeterminado", { referenceText: null }, () => "x")).toBe("Sem referência");
  expect(examResultStateLabel("elevado", { referenceText: null }, () => "Elevado")).toBe("Elevado");
});

test("o aviso do cadastro segue a ordem: aguardando, aplicado, só divergente", () => {
  expect(examReferenceNoticeKind(null)).toBeNull();
  expect(examReferenceNoticeKind({ patientMismatch: false, pendingCount: 0, registrationApplied: false })).toBeNull();
  expect(examReferenceNoticeKind({ patientMismatch: true, pendingCount: 2, registrationApplied: false })).toBe("pending");
  expect(examReferenceNoticeKind({ patientMismatch: true, pendingCount: 0, registrationApplied: true })).toBe("applied");
  expect(examReferenceNoticeKind({ patientMismatch: true, pendingCount: 0, registrationApplied: false })).toBe("mismatch");
});

test("textos de contagem concordam em número", () => {
  expect(pendingReferenceSentence(1)).toBe("As faixas por sexo e idade não foram aplicadas a 1 resultado.");
  expect(pendingReferenceSentence(9)).toBe("As faixas por sexo e idade não foram aplicadas a 9 resultados.");
  expect(referenceOptionsToggleLabel(12, false)).toBe("Ver as 12 faixas do laudo");
  expect(referenceOptionsToggleLabel(12, true)).toBe("Ocultar as 12 faixas do laudo");
});
