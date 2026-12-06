import type {
  AssessmentParameter,
  AssessmentParameterSet,
  BodyAssessment,
  FavorableChange,
  SaveAssessmentParameterPayload,
} from "../../api/types";

/** Chave da lista do médico no React Query; não leva o paciente porque vale para todos. */
export const assessmentParametersKey = ["assessments", "parameters"] as const;

/** Códigos do catálogo que a tela trata de forma própria. O resto é lido da API. */
const HEIGHT_CODE = "Altura";
const BMI_CODE = "Imc";

/** O IMC nunca é digitado: o backend deriva do peso e da altura. */
export function isCalculated(parameter: AssessmentParameter) {
  return parameter.code === BMI_CODE;
}

/** Altura é insumo do IMC, praticamente constante: entra no formulário e fica fora da tabela. */
export function isFormOnly(parameter: AssessmentParameter) {
  return parameter.code === HEIGHT_CODE;
}

export function allParameters(set: AssessmentParameterSet) {
  return [...set.inUse, ...set.hidden, ...set.suggestions, ...set.others];
}

export function heightParameterId(set: AssessmentParameterSet) {
  return allParameters(set).find(isFormOnly)?.id ?? null;
}

/** Campos do formulário de nova avaliação, na ordem da lista. */
export function formParameters(set: AssessmentParameterSet) {
  return set.inUse.filter((parameter) => !isCalculated(parameter));
}

/** Colunas da tabela e séries do gráfico, na ordem da lista. */
export function columnParameters(set: AssessmentParameterSet) {
  return set.inUse.filter((parameter) => !isFormOnly(parameter));
}

function hasValue(assessments: BodyAssessment[], parameter: AssessmentParameter) {
  return assessments.some((assessment) =>
    isCalculated(parameter)
      ? assessment.bmi !== null
      : assessment.measurements.some((m) => m.parameterId === parameter.id),
  );
}

/**
 * Parâmetros fora da lista do médico (ocultos por ele, sugestões que não adotou ou criados por
 * um colega) que têm medição neste paciente. A tela avisa e oferece mostrá-los, para que tirar
 * um parâmetro da lista nunca esconda um dado que existe.
 */
export function outsideWithData(set: AssessmentParameterSet, assessments: BodyAssessment[]) {
  return [...set.hidden, ...set.suggestions, ...set.others].filter(
    (parameter) => !isFormOnly(parameter) && hasValue(assessments, parameter),
  );
}

/** Ids de medições que a lista carregada não explica: outro médico criou o parâmetro depois. */
export function unknownParameterIds(set: AssessmentParameterSet, assessments: BodyAssessment[]) {
  const known = new Set(allParameters(set).map((parameter) => parameter.id));
  const unknown = new Set<string>();
  for (const assessment of assessments) {
    for (const measurement of assessment.measurements) {
      if (!known.has(measurement.parameterId)) unknown.add(measurement.parameterId);
    }
  }
  return [...unknown].sort();
}

export function originLabel(
  parameter: AssessmentParameter,
  list: "mine" | "others" = "mine",
) {
  if (isCalculated(parameter)) return "Calculado a partir do peso e da altura";
  if (isFormOnly(parameter)) return "Só no formulário · alimenta o IMC";
  if (parameter.origin === "Default") return "Padrão do sistema";
  if (parameter.origin === "Library") return `Sugestão de ${parameter.group ?? "especialidade"}`;
  return list === "others" ? "Criado por um colega" : "Criado por você";
}

/** "Peso (kg)"; sem unidade, só o nome. */
export function parameterLabel(parameter: AssessmentParameter) {
  return parameter.unit ? `${parameter.name} (${parameter.unit})` : parameter.name;
}

/** "Frequência cardíaca" vira "frequência cardíaca"; "PA sistólica", "IMC" e "DAS28" ficam. */
export function inSentence(name: string) {
  const first = name.split(" ")[0] ?? "";
  return /^[A-Z0-9]{2,}$/.test(first) ? name : name.charAt(0).toLowerCase() + name.slice(1);
}

export function listInPortuguese(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

/** Explica as cores da variação para as colunas que estão na tabela. */
export function tableNote(columns: AssessmentParameter[]) {
  const names = (favorable: FavorableChange) =>
    columns.filter((parameter) => parameter.favorable === favorable).map((p) => p.name);
  const down = names("Decrease").map(inSentence);
  const up = names("Increase").map(inSentence);
  const neutral = names("None").map((name, index) => (index === 0 ? name : inSentence(name)));

  const favorable = [
    down.length > 0 ? `queda em ${listInPortuguese(down)}` : null,
    up.length > 0 ? `aumento em ${listInPortuguese(up)}` : null,
  ].filter(Boolean);

  return [
    "Variação relativa à avaliação anterior.",
    favorable.length > 0 ? `Verde indica evolução favorável: ${favorable.join("; ")}.` : null,
    neutral.length > 0
      ? `${listInPortuguese(neutral)} ${neutral.length === 1 ? "mostra" : "mostram"} a variação em cinza, sem indicar melhora ou piora.`
      : null,
    columns.some(isCalculated)
      ? "O IMC é calculado a partir do peso e da altura registrados."
      : null,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Cor da série de cada parâmetro. As dos oito padrões são as do handoff original; elas se
 * repetem no vermelho e no verde da variação, que por isso nunca comunica só por cor.
 */
const catalogColors: Record<string, string> = {
  Peso: "#3b5bfe",
  Altura: "#64748b",
  Imc: "#e8404a",
  Gordura: "#f0a12e",
  Braco: "#35b7cd",
  Antebraco: "#2f9e57",
  Cintura: "#8b5cf6",
  Coxa: "#ec4899",
  Panturrilha: "#64748b",
  PressaoSistolica: "#b45309",
  PressaoDiastolica: "#0e7490",
  FrequenciaCardiaca: "#be123c",
  CircunferenciaAbdominal: "#0f766e",
  Quadril: "#a21caf",
  GlicemiaCapilar: "#c2410c",
  SaturacaoOxigenio: "#1d4ed8",
  PicoFluxoExpiratorio: "#4d7c0f",
  FrequenciaRespiratoria: "#7c3aed",
  PerimetroCefalico: "#475569",
  DorEscala: "#9f1239",
  Das28: "#3f6212",
};

const customColors = ["#0369a1", "#7e22ce", "#15803d", "#b91c1c", "#a16207", "#334155"];

function hash(text: string) {
  let value = 0;
  for (let index = 0; index < text.length; index += 1) {
    value = (value * 31 + text.charCodeAt(index)) >>> 0;
  }
  return value;
}

/**
 * Parâmetro criado não tem cor cadastrada: ela sai do id, para ser a mesma em toda visita e
 * não mudar quando a lista é reordenada. Dois criados só dividem uma cor depois que as seis
 * da paleta acabam.
 */
export function parameterColors(parameters: AssessmentParameter[]) {
  const colors = new Map<string, string>();
  const taken = new Set<number>();
  const custom = parameters
    .filter((parameter) => !parameter.code || !catalogColors[parameter.code])
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const parameter of parameters) {
    const color = parameter.code ? catalogColors[parameter.code] : undefined;
    if (color) colors.set(parameter.id, color);
  }
  for (const parameter of custom) {
    let slot = hash(parameter.id) % customColors.length;
    for (let tries = 0; tries < customColors.length && taken.has(slot); tries += 1) {
      slot = (slot + 1) % customColors.length;
    }
    taken.add(slot);
    colors.set(parameter.id, customColors[slot] as string);
  }
  return colors;
}

/** Limites do cadastro; espelham `AssessmentParameter` no backend. */
export const parameterLimits = {
  name: 40,
  unit: 12,
  maxAbsoluteValue: 9_999_999.99,
} as const;

export const unitSuggestions = [
  "kg", "cm", "mm", "%", "mmHg", "bpm", "irpm", "mg/dL", "L/min", "mL", "°", "°C", "pts", "s",
];

export const favorableOptions: Array<{ value: FavorableChange; label: string }> = [
  { value: "None", label: "Não indicar" },
  { value: "Decrease", label: "Quando desce" },
  { value: "Increase", label: "Quando sobe" },
];

export interface ParameterDraft {
  name: string;
  unit: string;
  decimals: number;
  min: string;
  max: string;
  favorable: FavorableChange;
}

export const emptyParameterDraft: ParameterDraft = {
  name: "",
  unit: "",
  decimals: 1,
  min: "",
  max: "",
  // Nem sempre subir ou descer é melhora: quem cria decide se a variação ganha cor.
  favorable: "None",
};

const boundFormatter = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 2,
  useGrouping: false,
});

export function draftFromParameter(parameter: AssessmentParameter): ParameterDraft {
  return {
    name: parameter.name,
    unit: parameter.unit,
    decimals: parameter.decimals,
    min: parameter.min === null ? "" : boundFormatter.format(parameter.min),
    max: parameter.max === null ? "" : boundFormatter.format(parameter.max),
    favorable: parameter.favorable,
  };
}

export interface ParameterDraftErrors {
  name?: string;
  unit?: string;
  range?: string;
}

export type ParameterDraftResult =
  | { ok: true; payload: SaveAssessmentParameterPayload }
  | { ok: false; errors: ParameterDraftErrors };

/** Aceita "84,5" e "84.5"; devolve null quando o campo ficou em branco. */
export function parseDecimal(value: string) {
  const trimmed = value.trim().replace(",", ".");
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function decimalPlaces(value: number) {
  const [, fraction = ""] = String(value).split(".");
  return fraction.length;
}

/** Sem acento, sem caixa e sem espaço repetido — a mesma comparação de nomes do backend. */
export function nameKey(name: string) {
  return name
    .trim()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .toUpperCase();
}

/**
 * Confere o cadastro de um parâmetro antes de chamar a API. `taken` são os nomes que já
 * existem na lista do médico (catálogo e criados por ele), fora o que está sendo editado.
 */
export function parseParameterDraft(draft: ParameterDraft, taken: string[]): ParameterDraftResult {
  const errors: ParameterDraftErrors = {};
  const name = draft.name.trim().replace(/\s+/g, " ");
  const unit = draft.unit.trim();

  if (!name) {
    errors.name = "Informe o nome do parâmetro.";
  } else if (taken.some((other) => nameKey(other) === nameKey(name))) {
    errors.name =
      "Já existe um parâmetro com este nome. Se estiver nas sugestões ou nos ocultos, é só adicionar por lá.";
  }
  if (!unit) errors.unit = "Informe a unidade.";

  const min = parseDecimal(draft.min);
  const max = parseDecimal(draft.max);
  const bounds = [min, max].filter((bound): bound is number => bound !== null);
  if (bounds.some(Number.isNaN)) {
    errors.range = "Informe números na faixa aceita.";
  } else if (bounds.some((bound) => Math.abs(bound) > parameterLimits.maxAbsoluteValue)) {
    errors.range = "A faixa aceita vai até 9.999.999,99.";
  } else if (bounds.some((bound) => decimalPlaces(bound) > draft.decimals)) {
    errors.range =
      draft.decimals === 0
        ? "Este parâmetro é inteiro: informe a faixa sem casas decimais."
        : "A faixa segue as casas decimais do parâmetro.";
  } else if (min !== null && max !== null && min >= max) {
    errors.range = "O máximo precisa ser maior que o mínimo.";
  }

  if (errors.name || errors.unit || errors.range) return { ok: false, errors };
  return {
    ok: true,
    payload: { name, unit, decimals: draft.decimals, min, max, favorable: draft.favorable },
  };
}

/** Move um item uma posição para cima (-1) ou para baixo (1); fora dos limites, não muda. */
export function moveItem<T>(items: T[], index: number, direction: -1 | 1) {
  const target = index + direction;
  if (index < 0 || target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target] as T, next[index] as T];
  return next;
}
