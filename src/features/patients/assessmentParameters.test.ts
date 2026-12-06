import { describe, expect, it } from "vitest";
import {
  columnParameters,
  emptyParameterDraft,
  formParameters,
  heightParameterId,
  inSentence,
  listInPortuguese,
  moveItem,
  nameKey,
  originLabel,
  outsideWithData,
  parameterColors,
  parameterLabel,
  parseParameterDraft,
  draftFromParameter,
  tableNote,
  unknownParameterIds,
  type ParameterDraft,
} from "./assessmentParameters";
import { assessment, catalog, customParameter, defaultSet } from "./assessmentTestData";

function draft(values: Partial<ParameterDraft>): ParameterDraft {
  return { ...emptyParameterDraft, name: "Escore de fadiga", unit: "pts", ...values };
}

describe("o que entra no formulário e na tabela", () => {
  const set = defaultSet();

  it("o formulário não pede o IMC e a tabela não mostra a altura", () => {
    expect(formParameters(set).map((p) => p.id)).not.toContain("Imc");
    expect(formParameters(set).map((p) => p.id)).toContain("Altura");
    expect(columnParameters(set).map((p) => p.id)).not.toContain("Altura");
    expect(columnParameters(set).map((p) => p.id)).toContain("Imc");
  });

  it("acha a altura mesmo quando ela está oculta", () => {
    const hidden = defaultSet({
      inUse: set.inUse.filter((p) => p.id !== "Altura"),
      hidden: [catalog.Altura],
    });

    expect(heightParameterId(hidden)).toBe("Altura");
  });
});

describe("parâmetros fora da lista", () => {
  const colleague = customParameter("c-colega", "Escore de fadiga", "pts");
  const set = defaultSet({
    inUse: defaultSet().inUse.filter((p) => !["Cintura", "Imc", "Altura"].includes(p.id)),
    hidden: [catalog.Cintura, catalog.Imc, catalog.Altura, catalog.Coxa],
    others: [colleague],
  });

  it("só avisa dos que têm medição neste paciente, e nunca da altura", () => {
    const list = [
      assessment("2026-01-21", [["Cintura", 84], ["Altura", 178], ["c-colega", 31]], 26.5),
    ];

    expect(outsideWithData(set, list).map((p) => p.id)).toEqual(["Cintura", "Imc", "c-colega"]);
    expect(outsideWithData(set, [assessment("2026-01-21", [["Peso", 84]])])).toEqual([]);
  });

  it("sugestão que um colega mediu também é avisada", () => {
    const list = [assessment("2026-01-21", [["PressaoSistolica", 128]])];

    expect(outsideWithData(defaultSet(), list).map((p) => p.id)).toEqual(["PressaoSistolica"]);
  });

  it("aponta as medições que a lista carregada não explica", () => {
    const list = [
      assessment("2026-01-21", [["Peso", 84], ["z-novo", 1]]),
      assessment("2025-11-12", [["a-novo", 2], ["z-novo", 3]]),
    ];

    expect(unknownParameterIds(set, list)).toEqual(["a-novo", "z-novo"]);
    expect(unknownParameterIds(set, [assessment("2026-01-21", [["c-colega", 31]])])).toEqual([]);
  });
});

describe("textos", () => {
  it("diz de onde vem cada parâmetro", () => {
    expect(originLabel(catalog.Peso)).toBe("Padrão do sistema");
    expect(originLabel(catalog.Imc)).toBe("Calculado a partir do peso e da altura");
    expect(originLabel(catalog.Altura)).toBe("Só no formulário · alimenta o IMC");
    expect(originLabel(catalog.PressaoSistolica)).toBe("Sugestão de Cardiologia");
    expect(originLabel(customParameter("c1", "Escore", "pts"))).toBe("Criado por você");
    expect(originLabel(customParameter("c1", "Escore", "pts"), "others")).toBe("Criado por um colega");
  });

  it("rótulo do campo leva a unidade quando existe", () => {
    expect(parameterLabel(catalog.Peso)).toBe("Peso (kg)");
    expect(parameterLabel(customParameter("c1", "Escore", ""))).toBe("Escore");
  });

  it("no meio da frase o nome perde a maiúscula, menos as siglas", () => {
    expect(inSentence("Frequência cardíaca")).toBe("frequência cardíaca");
    expect(inSentence("PA sistólica")).toBe("PA sistólica");
    expect(inSentence("IMC")).toBe("IMC");
    expect(inSentence("DAS28")).toBe("DAS28");
    expect(listInPortuguese(["a", "b", "c"])).toBe("a, b e c");
    expect(listInPortuguese(["a"])).toBe("a");
  });

  it("a nota cobre parâmetros sem sentido favorável e some com o que não está na tabela", () => {
    expect(tableNote([catalog.PressaoSistolica, catalog.Peso])).toBe(
      "Variação relativa à avaliação anterior. Verde indica evolução favorável: queda em peso. PA sistólica mostra a variação em cinza, sem indicar melhora ou piora.",
    );
    expect(tableNote([catalog.PressaoSistolica, catalog.FrequenciaCardiaca])).toBe(
      "Variação relativa à avaliação anterior. PA sistólica e frequência cardíaca mostram a variação em cinza, sem indicar melhora ou piora.",
    );
  });
});

describe("parameterColors", () => {
  it("catálogo tem cor fixa e parâmetros criados não repetem cor enquanto a paleta dá", () => {
    const custom = ["c1", "c2", "c3", "c4", "c5", "c6"].map((id) =>
      customParameter(id, `Escore ${id}`, "pts"),
    );
    const colors = parameterColors([catalog.Peso, ...custom]);

    expect(colors.get("Peso")).toBe("#3b5bfe");
    expect(new Set(custom.map((p) => colors.get(p.id))).size).toBe(6);
    // A cor não depende da ordem em que a lista chega.
    const reversed = parameterColors([...custom].reverse());
    expect(custom.map((p) => reversed.get(p.id))).toEqual(custom.map((p) => colors.get(p.id)));
  });
});

describe("parseParameterDraft", () => {
  const taken = ["Peso", "PA sistólica", "Meu escore"];

  it("monta o pedido com nome limpo, faixa opcional e variação escolhida", () => {
    expect(
      parseParameterDraft(
        draft({ name: "  Escore   de fadiga ", decimals: 0, min: "0", max: "52", favorable: "Decrease" }),
        taken,
      ),
    ).toEqual({
      ok: true,
      payload: { name: "Escore de fadiga", unit: "pts", decimals: 0, min: 0, max: 52, favorable: "Decrease" },
    });
    expect(parseParameterDraft(draft({}), taken)).toMatchObject({
      ok: true,
      payload: { min: null, max: null, favorable: "None", decimals: 1 },
    });
  });

  it("exige nome e unidade", () => {
    expect(parseParameterDraft(draft({ name: " ", unit: "" }), taken)).toEqual({
      ok: false,
      errors: { name: "Informe o nome do parâmetro.", unit: "Informe a unidade." },
    });
  });

  it("recusa nome que já está na lista, sem ligar para acento ou caixa", () => {
    for (const name of ["peso", "PA SISTOLICA", "meu  escore"]) {
      const result = parseParameterDraft(draft({ name }), taken);
      expect(!result.ok && result.errors.name).toMatch(/Já existe um parâmetro com este nome/);
    }
    expect(nameKey(" Braço ")).toBe(nameKey("BRACO"));
  });

  it("confere a faixa", () => {
    const range = (values: Partial<ParameterDraft>) => {
      const result = parseParameterDraft(draft(values), taken);
      return result.ok ? null : result.errors.range;
    };

    expect(range({ min: "dez" })).toBe("Informe números na faixa aceita.");
    expect(range({ min: "10", max: "10" })).toBe("O máximo precisa ser maior que o mínimo.");
    expect(range({ min: "10", max: "5" })).toBe("O máximo precisa ser maior que o mínimo.");
    expect(range({ decimals: 0, min: "0,5" })).toBe(
      "Este parâmetro é inteiro: informe a faixa sem casas decimais.",
    );
    expect(range({ decimals: 1, max: "10,25" })).toBe("A faixa segue as casas decimais do parâmetro.");
    expect(range({ max: "10000000" })).toBe("A faixa aceita vai até 9.999.999,99.");
    expect(range({ decimals: 2, min: "-2,5", max: "2,5" })).toBeNull();
  });

  it("a edição parte do parâmetro como está gravado", () => {
    expect(
      draftFromParameter(customParameter("c1", "Escore", "pts", { decimals: 2, min: 0, max: 52.5, favorable: "Increase" })),
    ).toEqual({ name: "Escore", unit: "pts", decimals: 2, min: "0", max: "52,5", favorable: "Increase" });
  });
});

describe("moveItem", () => {
  it("troca com o vizinho e ignora o que passaria da ponta", () => {
    expect(moveItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveItem(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });
});
