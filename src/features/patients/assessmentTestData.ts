import type {
  AssessmentParameter,
  AssessmentParameterSet,
  BodyAssessment,
} from "../../api/types";

/**
 * Dados de teste das avaliações. Os ids dos parâmetros do catálogo são o próprio código
 * ("Peso", "Imc"), para os testes lerem bem; na API são UUIDs.
 */
export function parameter(
  code: string,
  name: string,
  unit: string,
  overrides: Partial<AssessmentParameter> = {},
): AssessmentParameter {
  return {
    id: code,
    code,
    name,
    unit,
    decimals: 1,
    min: null,
    max: null,
    favorable: "None",
    origin: "Default",
    group: null,
    hasMeasurements: false,
    ...overrides,
  };
}

export const catalog = {
  Peso: parameter("Peso", "Peso", "kg", { min: 1, max: 400, favorable: "Decrease" }),
  Altura: parameter("Altura", "Altura", "cm", { min: 30, max: 250 }),
  Imc: parameter("Imc", "IMC", "kg/m²", { favorable: "Decrease" }),
  Gordura: parameter("Gordura", "Gordura", "%", { min: 1, max: 75, favorable: "Decrease" }),
  Braco: parameter("Braco", "Braço", "cm", { min: 5, max: 300, favorable: "Increase" }),
  Antebraco: parameter("Antebraco", "Antebraço", "cm", { min: 5, max: 300, favorable: "Increase" }),
  Cintura: parameter("Cintura", "Cintura", "cm", { min: 5, max: 300, favorable: "Decrease" }),
  Coxa: parameter("Coxa", "Coxa", "cm", { min: 5, max: 300, favorable: "Increase" }),
  Panturrilha: parameter("Panturrilha", "Panturrilha", "cm", { min: 5, max: 300, favorable: "Increase" }),
  PressaoSistolica: parameter("PressaoSistolica", "PA sistólica", "mmHg", {
    decimals: 0, min: 40, max: 300, origin: "Library", group: "Cardiologia",
  }),
  PressaoDiastolica: parameter("PressaoDiastolica", "PA diastólica", "mmHg", {
    decimals: 0, min: 20, max: 200, origin: "Library", group: "Cardiologia",
  }),
  FrequenciaCardiaca: parameter("FrequenciaCardiaca", "Frequência cardíaca", "bpm", {
    decimals: 0, min: 20, max: 250, origin: "Library", group: "Cardiologia",
  }),
  Das28: parameter("Das28", "DAS28", "pts", {
    decimals: 2, min: 0, max: 10, favorable: "Decrease", origin: "Library", group: "Reumatologia e dor",
  }),
} satisfies Record<string, AssessmentParameter>;

export function customParameter(
  id: string,
  name: string,
  unit: string,
  overrides: Partial<AssessmentParameter> = {},
): AssessmentParameter {
  return parameter(id, name, unit, { code: null, origin: "Custom", ...overrides });
}

/** A lista de quem nunca personalizou: os padrões em uso e as sugestões à disposição. */
export function defaultSet(overrides: Partial<AssessmentParameterSet> = {}): AssessmentParameterSet {
  return {
    inUse: [
      catalog.Peso, catalog.Altura, catalog.Imc, catalog.Gordura, catalog.Braco,
      catalog.Antebraco, catalog.Cintura, catalog.Coxa, catalog.Panturrilha,
    ],
    hidden: [],
    suggestions: [
      catalog.PressaoSistolica, catalog.PressaoDiastolica, catalog.FrequenciaCardiaca, catalog.Das28,
    ],
    others: [],
    ...overrides,
  };
}

export function assessment(
  assessedOn: string,
  measurements: Array<[parameterId: string, value: number]>,
  bmi: number | null = null,
  patientId = "p1",
): BodyAssessment {
  return {
    id: assessedOn,
    patientId,
    assessedOn,
    createdAtUtc: `${assessedOn}T12:00:00Z`,
    measurements: measurements.map(([parameterId, value]) => ({ parameterId, value })),
    bmi,
  };
}
