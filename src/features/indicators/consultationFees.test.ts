import { expect, test } from "vitest";
import type { ConsultationFees } from "../../api/types";
import {
  consultationFeesSchema,
  feePlanFields,
  feesFormDefaults,
  feesRequest,
  formatAmountInput,
  hasAnyFee,
  parseAmount,
} from "./consultationFees";

const catalog = [
  { id: "plan-amil", name: "Amil" },
  { id: "plan-bradesco", name: "Bradesco Saúde" },
  { id: "plan-unimed", name: "Unimed" },
];

const fees: ConsultationFees = {
  doctorUserId: "user-1",
  privateAmount: 380,
  plans: [{ healthcarePlanId: "plan-unimed", amount: 150.5 }],
  unpricedCompleted: 4,
};

test("lê valores digitados no formato brasileiro", () => {
  expect(parseAmount("380")).toBe(380);
  expect(parseAmount("380,5")).toBe(380.5);
  expect(parseAmount("380,50")).toBe(380.5);
  expect(parseAmount("1.234,56")).toBe(1234.56);
  expect(parseAmount("1.500")).toBe(1500);
  expect(parseAmount("R$ 1.500,00")).toBe(1500);
  expect(parseAmount("0")).toBe(0);
  expect(parseAmount("380.50")).toBe(380.5);
});

test("campo vazio é sem valor; texto inválido não vira número", () => {
  expect(parseAmount("")).toBeNull();
  expect(parseAmount("   ")).toBeNull();
  expect(parseAmount("abc")).toBeUndefined();
  expect(parseAmount("-10")).toBeUndefined();
  expect(parseAmount("10,999")).toBeUndefined();
  expect(parseAmount("1,234,56")).toBeUndefined();
  expect(parseAmount("1000000")).toBeUndefined();
  expect(parseAmount("999999,99")).toBe(999999.99);
});

test("devolve o valor salvo ao campo com centavos e sem separador de milhar", () => {
  expect(formatAmountInput(380)).toBe("380,00");
  expect(formatAmountInput(1234.5)).toBe("1234,50");
  expect(formatAmountInput(null)).toBe("");
});

test("campos de convênio: os que o médico atende e os que já têm valor, por nome", () => {
  expect(feePlanFields(["plan-bradesco", "plan-amil"], fees, catalog)).toEqual([
    { id: "plan-amil", name: "Amil" },
    { id: "plan-bradesco", name: "Bradesco Saúde" },
    { id: "plan-unimed", name: "Unimed" },
  ]);
  expect(feePlanFields(["plan-fora"], { ...fees, plans: [] }, catalog)).toEqual([
    { id: "plan-fora", name: "Convênio fora do catálogo" },
  ]);
});

test("formulário parte da tabela salva e o pedido leva só o que tem valor", () => {
  const fields = feePlanFields(["plan-amil"], fees, catalog);
  const defaults = feesFormDefaults(fees, fields);
  expect(defaults).toEqual({
    privateAmount: "380,00",
    plans: { "plan-amil": "", "plan-unimed": "150,50" },
  });

  expect(feesRequest({ privateAmount: "", plans: { "plan-amil": "120", "plan-unimed": "" } })).toEqual({
    privateAmount: null,
    plans: [{ healthcarePlanId: "plan-amil", amount: 120 }],
  });
  expect(feesRequest(defaults)).toEqual({
    privateAmount: 380,
    plans: [{ healthcarePlanId: "plan-unimed", amount: 150.5 }],
  });
});

test("o schema aponta o campo com valor inválido", () => {
  const result = consultationFeesSchema.safeParse({
    privateAmount: "380,00",
    plans: { "plan-amil": "doze" },
  });
  expect(result.success).toBe(false);
  expect(result.error?.issues[0].path).toEqual(["plans", "plan-amil"]);
  expect(consultationFeesSchema.safeParse({ privateAmount: "", plans: {} }).success).toBe(true);
});

test("tabela sem nenhum valor não tem o que aplicar", () => {
  expect(hasAnyFee(fees)).toBe(true);
  expect(hasAnyFee({ ...fees, privateAmount: null, plans: [] })).toBe(false);
  expect(hasAnyFee({ ...fees, privateAmount: 0, plans: [] })).toBe(true);
});
