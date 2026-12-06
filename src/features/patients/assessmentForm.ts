import type { AssessmentParameter } from "../../api/types";
import { decimalPlaces, parseDecimal } from "./assessmentParameters";

/** O que foi digitado em cada campo, por id de parâmetro. Campo ausente é campo em branco. */
export type AssessmentDraft = Record<string, string>;

export const emptyDraft: AssessmentDraft = {};

export interface MeasurementPayload {
  parameterId: string;
  value: number;
}

export interface DraftErrors {
  assessedOn?: string;
  fields: Record<string, string>;
  summary?: string;
}

export type DraftResult =
  | { ok: true; measurements: MeasurementPayload[] }
  | { ok: false; errors: DraftErrors };

export function todayIso(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const boundFormatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

function withUnit(value: number, unit: string) {
  const text = boundFormatter.format(value);
  return unit ? `${text} ${unit}` : text;
}

/** A faixa é de cada parâmetro e só barra digitação trocada; quem decide é o servidor. */
function rangeError(parameter: AssessmentParameter, value: number) {
  const { min, max, unit } = parameter;
  if ((min === null || value >= min) && (max === null || value <= max)) return null;
  if (min !== null && max !== null) {
    return `Informe entre ${boundFormatter.format(min)} e ${withUnit(max, unit)}.`;
  }
  return min !== null ? `Informe ${withUnit(min, unit)} ou mais.` : `Informe até ${withUnit(max as number, unit)}.`;
}

/**
 * Campo em branco significa "não medido nesta data" — nunca repete o valor da avaliação
 * anterior. Herdar em silêncio gravaria uma medição que ninguém fez; a tabela já sabe
 * mostrar lacuna, e o valor anterior aparece como referência abaixo do campo.
 */
export function parseAssessmentDraft(
  assessedOn: string,
  draft: AssessmentDraft,
  parameters: AssessmentParameter[],
  today = todayIso(),
): DraftResult {
  const errors: DraftErrors = { fields: {} };
  const measurements: MeasurementPayload[] = [];

  if (!assessedOn) {
    errors.assessedOn = "Informe a data da avaliação.";
  } else if (assessedOn > today) {
    errors.assessedOn = "A data da avaliação não pode estar no futuro.";
  }

  for (const parameter of parameters) {
    const value = parseDecimal(draft[parameter.id] ?? "");
    if (value === null) continue;

    if (Number.isNaN(value)) {
      errors.fields[parameter.id] = "Informe um número.";
      continue;
    }

    const outOfRange = rangeError(parameter, value);
    if (outOfRange) {
      errors.fields[parameter.id] = outOfRange;
      continue;
    }

    // Arredondar em silêncio trocaria o número digitado por outro: 120,5 não é 121.
    if (decimalPlaces(value) > parameter.decimals) {
      errors.fields[parameter.id] =
        parameter.decimals === 0
          ? "Informe um número inteiro."
          : `Use no máximo ${parameter.decimals} ${parameter.decimals === 1 ? "casa decimal" : "casas decimais"}.`;
      continue;
    }

    measurements.push({ parameterId: parameter.id, value });
  }

  if (measurements.length === 0 && Object.keys(errors.fields).length === 0) {
    errors.summary = "Preencha ao menos uma medida.";
  }

  if (errors.assessedOn || errors.summary || Object.keys(errors.fields).length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, measurements };
}
