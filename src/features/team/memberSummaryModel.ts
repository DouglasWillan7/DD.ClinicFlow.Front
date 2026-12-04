import type { DoctorScheduleInterval, ScheduleDay } from "../../api/types";
import type { DoctorDraft } from "../clinic/healthcarePlansDraft";
import type { ScheduleDraft } from "../clinic/scheduleForm";
import { summarizeWeek } from "../clinic/weekSummary";
import type { ClinicMemberFormValue } from "./memberFormModel";

/** Rótulos dos campos, na ordem em que aparecem no formulário. */
const fieldLabels: Array<[keyof ClinicMemberFormValue, string]> = [
  ["name", "Nome completo"],
  ["countryCode", "País do documento"],
  ["documentType", "Tipo de documento"],
  ["document", "Documento"],
  ["email", "E-mail na clínica"],
  ["phone", "Telefone"],
  ["role", "Papel"],
  ["isAdmin", "Administração"],
  ["professionalAuthority", "Conselho profissional"],
  ["professionalRegistrationNumber", "Número do registro"],
  ["professionalRegistrationRegion", "Região do registro"],
  ["professionalRegistrationCountryCode", "País do registro"],
  ["specialty", "Especialidade"],
  ["rqe", "RQE"],
  ["practiceAreas", "Áreas de atuação"],
  ["bio", "Biografia profissional"],
  ["defaultAppointmentDurationMinutes", "Duração padrão da consulta"],
];

/**
 * Campos obrigatórios ainda vazios, com o rótulo do formulário. Segue as mesmas regras de
 * `createClinicMemberSchema`: é um aviso antes de salvar, não a validação.
 */
export function missingMemberFields(
  value: ClinicMemberFormValue,
  mode: "create" | "edit",
): string[] {
  const missing: string[] = [];
  if (mode === "create") {
    if (!value.name.trim()) missing.push("Nome completo");
    const cpf = value.countryCode === "BR" && value.documentType === "CPF";
    if (cpf ? value.document.replace(/\D/g, "").length !== 11 : !value.document.trim()) {
      missing.push("Documento");
    }
  }
  if (!value.email.trim()) missing.push("E-mail na clínica");
  if (!value.phone.trim()) missing.push("Telefone");
  if (value.role === "Doctor" && !value.defaultAppointmentDurationMinutes) {
    missing.push("Duração padrão da consulta");
  }
  return missing;
}

/** Rótulos dos campos alterados e ainda não salvos, na ordem do formulário. */
export function changedMemberFields(
  dirtyFields: Partial<Record<keyof ClinicMemberFormValue, unknown>>,
): string[] {
  return fieldLabels.filter(([field]) => Boolean(dirtyFields[field])).map(([, label]) => label);
}

/** Registro do médico numa linha: "CRM 123456 · SP". */
export function registrationSummary(value: ClinicMemberFormValue) {
  return [
    [value.professionalAuthority.trim(), value.professionalRegistrationNumber.trim()]
      .filter(Boolean)
      .join(" "),
    value.professionalRegistrationRegion.trim(),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A semana que está sendo montada no cadastro, nas mesmas linhas da visão geral do perfil. */
export function draftWeekSummary(draft: ScheduleDraft) {
  const intervals: DoctorScheduleInterval[] = (Object.keys(draft) as ScheduleDay[]).flatMap(
    (dayOfWeek) =>
      draft[dayOfWeek]
        .filter((interval) => interval.startLocal && interval.endLocal)
        .map((interval) => ({
          id: interval.id,
          dayOfWeek,
          startLocal: interval.startLocal,
          endLocal: interval.endLocal,
        })),
  );
  return summarizeWeek({ intervals });
}

/** Convênios escolhidos no cadastro: o padrão da clínica ou quantos foram marcados. */
export function plansSummary(draft: DoctorDraft, selectedCount: number) {
  if (draft.mode === "ClinicDefault") return "Padrão da clínica";
  return selectedCount === 1 ? "1 convênio próprio" : `${selectedCount} convênios próprios`;
}
