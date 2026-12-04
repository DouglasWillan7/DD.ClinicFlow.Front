import { expect, test } from "vitest";
import { emptyScheduleDraft } from "../clinic/scheduleForm";
import { emptyClinicMemberForm } from "./memberFormModel";
import {
  changedMemberFields,
  draftWeekSummary,
  missingMemberFields,
  plansSummary,
  registrationSummary,
} from "./memberSummaryModel";

test("no cadastro lista os obrigatórios vazios, na ordem do formulário", () => {
  expect(missingMemberFields(emptyClinicMemberForm, "create")).toEqual([
    "Nome completo",
    "Documento",
    "E-mail na clínica",
    "Telefone",
  ]);
});

test("médico também precisa da duração da consulta; CPF incompleto ainda falta", () => {
  expect(
    missingMemberFields(
      {
        ...emptyClinicMemberForm,
        name: "Rui Antunes",
        document: "123.456",
        email: "rui@centro.test",
        phone: "+5511999998888",
        role: "Doctor",
      },
      "create",
    ),
  ).toEqual(["Documento", "Duração padrão da consulta"]);
});

test("na edição o nome e o documento não entram: não mudam pelo vínculo", () => {
  expect(missingMemberFields({ ...emptyClinicMemberForm, phone: "+5511999998888" }, "edit")).toEqual([
    "E-mail na clínica",
  ]);
});

test("alterações não salvas saem com o rótulo do campo, na ordem do formulário", () => {
  expect(changedMemberFields({ specialty: true, phone: true, isAdmin: false })).toEqual([
    "Telefone",
    "Especialidade",
  ]);
});

test("registro junta conselho, número e região", () => {
  expect(
    registrationSummary({
      ...emptyClinicMemberForm,
      professionalAuthority: "CRM",
      professionalRegistrationNumber: "123456",
      professionalRegistrationRegion: "SP",
    }),
  ).toBe("CRM 123456 · SP");
  expect(registrationSummary(emptyClinicMemberForm)).toBe("");
});

test("a semana do rascunho agrupa dias iguais e ignora período incompleto", () => {
  const draft = emptyScheduleDraft();
  draft.Monday = [{ id: "a", startLocal: "08:00", endLocal: "12:00" }];
  draft.Tuesday = [{ id: "b", startLocal: "08:00", endLocal: "12:00" }];
  draft.Friday = [{ id: "c", startLocal: "14:00", endLocal: "" }];

  expect(draftWeekSummary(draft)).toEqual([{ label: "Segunda a terça", hours: "08:00–12:00" }]);
  expect(draftWeekSummary(emptyScheduleDraft())).toEqual([]);
});

test("convênios dizem se seguem o padrão ou quantos são próprios", () => {
  expect(plansSummary({ mode: "ClinicDefault", planIds: [] }, 0)).toBe("Padrão da clínica");
  expect(plansSummary({ mode: "Custom", planIds: ["a"] }, 1)).toBe("1 convênio próprio");
  expect(plansSummary({ mode: "Custom", planIds: ["a", "b"] }, 2)).toBe("2 convênios próprios");
});
