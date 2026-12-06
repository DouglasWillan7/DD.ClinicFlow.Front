import { describe, expect, it } from "vitest";
import {
  emptyDraft,
  parseAssessmentDraft,
  todayIso,
  type AssessmentDraft,
} from "./assessmentForm";
import { formParameters } from "./assessmentParameters";
import { catalog, customParameter, defaultSet } from "./assessmentTestData";

const TODAY = "2026-08-09";
const fields = formParameters(defaultSet());

function draft(values: AssessmentDraft): AssessmentDraft {
  return { ...emptyDraft, ...values };
}

describe("parseAssessmentDraft", () => {
  it("aceita vírgula e ponto como separador decimal", () => {
    const result = parseAssessmentDraft(
      TODAY,
      draft({ Peso: "84,1", Cintura: "84.5" }),
      fields,
      TODAY,
    );

    expect(result).toEqual({
      ok: true,
      measurements: [
        { parameterId: "Peso", value: 84.1 },
        { parameterId: "Cintura", value: 84.5 },
      ],
    });
  });

  it("campo em branco não vira medida — não herda o valor anterior", () => {
    const result = parseAssessmentDraft(TODAY, draft({ Peso: "84,1" }), fields, TODAY);

    expect(result.ok).toBe(true);
    expect(result.ok && result.measurements.map((m) => m.parameterId)).toEqual(["Peso"]);
  });

  it("exige ao menos uma medida", () => {
    const result = parseAssessmentDraft(TODAY, emptyDraft, fields, TODAY);

    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.summary).toBe("Preencha ao menos uma medida.");
  });

  it("recusa data no futuro e data vazia", () => {
    expect(
      parseAssessmentDraft("2026-08-10", draft({ Peso: "84" }), fields, TODAY),
    ).toMatchObject({
      ok: false,
      errors: { assessedOn: "A data da avaliação não pode estar no futuro." },
    });
    expect(parseAssessmentDraft("", draft({ Peso: "84" }), fields, TODAY)).toMatchObject({
      ok: false,
      errors: { assessedOn: "Informe a data da avaliação." },
    });
  });

  it("recusa texto que não é número", () => {
    const result = parseAssessmentDraft(TODAY, draft({ Peso: "oitenta" }), fields, TODAY);

    expect(!result.ok && result.errors.fields.Peso).toBe("Informe um número.");
  });

  // A faixa é a da grandeza: 380 passa na balança e reprova no braço.
  it("aplica a faixa de sanidade de cada grandeza", () => {
    expect(parseAssessmentDraft(TODAY, draft({ Peso: "380" }), fields, TODAY).ok).toBe(true);

    const arm = parseAssessmentDraft(TODAY, draft({ Braco: "380" }), fields, TODAY);
    expect(!arm.ok && arm.errors.fields.Braco).toBe("Informe entre 5 e 300 cm.");

    const fat = parseAssessmentDraft(TODAY, draft({ Gordura: "90" }), fields, TODAY);
    expect(!fat.ok && fat.errors.fields.Gordura).toBe("Informe entre 1 e 75 %.");
  });

  // Arredondar em silêncio trocaria o número digitado por outro.
  it("recusa mais casas decimais do que o parâmetro aceita, em vez de arredondar", () => {
    const weight = parseAssessmentDraft(TODAY, draft({ Peso: "84,16" }), fields, TODAY);
    expect(!weight.ok && weight.errors.fields.Peso).toBe("Use no máximo 1 casa decimal.");

    const pressure = [catalog.PressaoSistolica, catalog.Das28];
    const broken = parseAssessmentDraft(TODAY, { PressaoSistolica: "120,5" }, pressure, TODAY);
    expect(!broken.ok && broken.errors.fields.PressaoSistolica).toBe("Informe um número inteiro.");

    expect(parseAssessmentDraft(TODAY, { PressaoSistolica: "120", Das28: "3,25" }, pressure, TODAY))
      .toEqual({
        ok: true,
        measurements: [
          { parameterId: "PressaoSistolica", value: 120 },
          { parameterId: "Das28", value: 3.25 },
        ],
      });
  });

  it("só lê os campos dos parâmetros recebidos, na ordem deles", () => {
    const result = parseAssessmentDraft(
      TODAY,
      { Peso: "84", PressaoSistolica: "120" },
      [catalog.PressaoSistolica],
      TODAY,
    );

    expect(result).toEqual({ ok: true, measurements: [{ parameterId: "PressaoSistolica", value: 120 }] });
  });

  it("parâmetro com faixa parcial ou sem faixa descreve o limite que existe", () => {
    const onlyMin = customParameter("c1", "Escore", "pts", { min: 0 });
    const onlyMax = customParameter("c2", "Ângulo", "°", { max: 180 });
    const free = customParameter("c3", "Saldo", "mL");

    const low = parseAssessmentDraft(TODAY, { c1: "-1" }, [onlyMin], TODAY);
    expect(!low.ok && low.errors.fields.c1).toBe("Informe 0 pts ou mais.");
    const high = parseAssessmentDraft(TODAY, { c2: "181" }, [onlyMax], TODAY);
    expect(!high.ok && high.errors.fields.c2).toBe("Informe até 180 °.");
    expect(parseAssessmentDraft(TODAY, { c3: "-350" }, [free], TODAY).ok).toBe(true);
  });
});

describe("todayIso", () => {
  it("usa a data local, não o UTC — a avaliação é registrada no fuso da clínica", () => {
    // 23h em São Paulo (UTC-3) já é o dia seguinte em UTC.
    expect(todayIso(new Date(2026, 7, 9, 23, 30))).toBe("2026-08-09");
  });
});
