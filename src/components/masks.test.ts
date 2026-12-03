import { describe, expect, test } from "vitest";
import { formatCep, formatCnpj, formatCpf } from "./masks";

describe("máscaras", () => {
  test("o CPF ganha os separadores conforme os dígitos chegam", () => {
    expect(formatCpf("")).toBe("");
    expect(formatCpf("529")).toBe("529");
    expect(formatCpf("5299")).toBe("529.9");
    expect(formatCpf("5299822")).toBe("529.982.2");
    expect(formatCpf("5299822472")).toBe("529.982.247-2");
    expect(formatCpf("52998224725")).toBe("529.982.247-25");
  });

  test("o CPF aceita valor colado com máscara e descarta o excesso", () => {
    expect(formatCpf("529.982.247-25")).toBe("529.982.247-25");
    expect(formatCpf("529.982.247-2599")).toBe("529.982.247-25");
    expect(formatCpf("cpf 529 982")).toBe("529.982");
  });

  test("apagar o último dígito não deixa separador pendurado", () => {
    expect(formatCpf("529.982.247-")).toBe("529.982.247");
    expect(formatCpf("529.")).toBe("529");
    expect(formatCep("01310-")).toBe("01310");
    expect(formatCnpj("11.444.777/")).toBe("11.444.777");
  });

  test("o CNPJ segue 00.000.000/0000-00", () => {
    expect(formatCnpj("11")).toBe("11");
    expect(formatCnpj("11444")).toBe("11.444");
    expect(formatCnpj("114447770001")).toBe("11.444.777/0001");
    expect(formatCnpj("11444777000161")).toBe("11.444.777/0001-61");
    expect(formatCnpj("11.444.777/0001-6199")).toBe("11.444.777/0001-61");
  });

  test("o CEP segue 00000-000", () => {
    expect(formatCep("01310")).toBe("01310");
    expect(formatCep("013101")).toBe("01310-1");
    expect(formatCep("01310100")).toBe("01310-100");
    expect(formatCep("01310-1009")).toBe("01310-100");
  });
});
