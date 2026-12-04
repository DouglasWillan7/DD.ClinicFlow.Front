import { z } from "zod";
import type {
  ConsultationFees,
  ConsultationFeesRequest,
  HealthcarePlan,
} from "../../api/types";

/** Mesmo teto de `PUT /doctors/{id}/consultation-fees`. */
export const maxAmount = 999_999.99;

/**
 * Lê um valor em reais digitado à mão. Devolve `null` para campo vazio (sem valor)
 * e `undefined` para texto que não é um valor válido.
 */
export function parseAmount(text: string): number | null | undefined {
  const raw = text.replace(/R\$/i, "").replace(/\s/g, "");
  if (raw === "") return null;

  let normalized: string;
  if (raw.includes(",")) {
    // Formato brasileiro: ponto separa milhar, vírgula separa centavos.
    if (!/^\d{1,3}(\.\d{3})*,\d{1,2}$|^\d+,\d{1,2}$/.test(raw)) return undefined;
    normalized = raw.replaceAll(".", "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) {
    // "1.500" é mil e quinhentos, não um e meio.
    normalized = raw.replaceAll(".", "");
  } else {
    normalized = raw;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return undefined;
  const value = Number(normalized);
  return value <= maxAmount ? value : undefined;
}

const amountInputFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
});

/** Valor salvo de volta para o campo, com centavos: "380,00". */
export function formatAmountInput(value: number | null | undefined) {
  return value === null || value === undefined ? "" : amountInputFormat.format(value);
}

const amountText = z
  .string()
  .refine(
    (text) => parseAmount(text) !== undefined,
    "Informe um valor em reais de 0,00 a 999.999,99, como 380,00.",
  );

export const consultationFeesSchema = z.object({
  privateAmount: amountText,
  /** Um campo por convênio, indexado pelo id; vazio significa sem valor. */
  plans: z.record(z.string(), amountText),
});

export type ConsultationFeesForm = z.infer<typeof consultationFeesSchema>;

export interface FeePlanField {
  id: string;
  name: string;
}

/**
 * Convênios que ganham campo: os que o médico atende hoje e os que já têm valor
 * na tabela (um convênio que ele deixou de atender continua visível para ser limpo).
 */
export function feePlanFields(
  acceptedPlanIds: readonly string[],
  fees: ConsultationFees,
  catalog: readonly HealthcarePlan[],
): FeePlanField[] {
  const names = new Map(catalog.map((plan) => [plan.id, plan.name]));
  const ids = new Set([...acceptedPlanIds, ...fees.plans.map((plan) => plan.healthcarePlanId)]);
  return [...ids]
    .map((id) => ({ id, name: names.get(id) ?? "Convênio fora do catálogo" }))
    .sort((first, second) => first.name.localeCompare(second.name, "pt-BR"));
}

export function feesFormDefaults(
  fees: ConsultationFees,
  fields: readonly FeePlanField[],
): ConsultationFeesForm {
  const saved = new Map(fees.plans.map((plan) => [plan.healthcarePlanId, plan.amount]));
  return {
    privateAmount: formatAmountInput(fees.privateAmount),
    plans: Object.fromEntries(fields.map((field) => [field.id, formatAmountInput(saved.get(field.id))])),
  };
}

/** A lista substitui a tabela inteira: convênio com campo vazio sai dela. */
export function feesRequest(form: ConsultationFeesForm): ConsultationFeesRequest {
  return {
    privateAmount: parseAmount(form.privateAmount) ?? null,
    plans: Object.entries(form.plans).flatMap(([healthcarePlanId, text]) => {
      const amount = parseAmount(text);
      return typeof amount === "number" ? [{ healthcarePlanId, amount }] : [];
    }),
  };
}

export function hasAnyFee(fees: ConsultationFees) {
  return fees.privateAmount !== null || fees.plans.length > 0;
}

export function consultationFeesKey(doctorUserId: string) {
  return ["consultation-fees", doctorUserId] as const;
}
