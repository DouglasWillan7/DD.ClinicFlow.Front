import type { ExamStatus, PatientExamPage } from "../../../api/types";

/**
 * Recorte de estado da tabela. O filtro continua indo para a API como lista de estados; os chips
 * só escolhem a lista.
 */
export type ExamStatusScope = "all" | "open" | "validated";

export const examStatusScopes: readonly { value: ExamStatusScope; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "open", label: "Em aberto" },
  { value: "validated", label: "Validados" },
];

// Tudo que ainda pede alguma ação ou espera: revisar, tentar de novo, aguardar ou pedir análise.
const openStatuses: ExamStatus[] = ["Em revisão", "Falhou", "Pendente", "Processando", "Sem análise"];

export function statusesForScope(scope: ExamStatusScope): ExamStatus[] {
  if (scope === "open") return [...openStatuses];
  if (scope === "validated") return ["Validado"];
  return [];
}

export function statusScopeOf(statuses: readonly ExamStatus[]): ExamStatusScope {
  if (statuses.length === 0) return "all";
  return statuses.every((status) => status === "Validado") ? "validated" : "open";
}

export function flattenExamPages(pages: PatientExamPage[]) {
  const found = new Set<string>();
  return pages.flatMap((page) => page.items).filter((item) => {
    if (found.has(item.id)) return false;
    found.add(item.id);
    return true;
  });
}
