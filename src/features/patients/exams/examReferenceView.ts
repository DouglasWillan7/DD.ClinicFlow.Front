import type {
  ClinicalReferenceState,
  ExamReferenceContext,
  ExamReferenceFields,
  ExamReferenceOption,
  ExamReferenceSelection,
} from "../../../api/types";

export type ExamReferenceInput = ExamReferenceFields & { referenceText?: string | null };

export interface ExamReferenceGroup {
  title: string | null;
  options: ExamReferenceOption[];
}

export interface ExamReferenceView {
  /** A faixa aplicada, ou a referência em texto de um exame anterior às faixas por linha. */
  mainText: string | null;
  /** A quem a faixa aplicada se destina, com as palavras do laudo. */
  criterion: string | null;
  /** Por que nenhuma faixa foi aplicada; nulo quando há faixa ou não há o que explicar. */
  pendingLabel: string | null;
  /** Poucas linhas que servem ao paciente: cabem na célula sem abrir a lista. */
  inlineOptions: ExamReferenceOption[];
  options: ExamReferenceOption[];
  groups: ExamReferenceGroup[];
}

/** Acima disso as linhas que servem ao paciente ficam só na lista expandida. */
const inlineLimit = 3;

const pendingLabels: Record<Exclude<ExamReferenceSelection, "aplicada">, string> = {
  condicional: "Depende de condição clínica",
  divergente: "Faixa por sexo e idade não aplicada",
  "sem-contexto": "Faltam dados para escolher a faixa",
  indefinida: "Faixa não escolhida",
};

function isPending(value: unknown): value is Exclude<ExamReferenceSelection, "aplicada"> {
  return typeof value === "string" && value in pendingLabels;
}

function groupOptions(options: ExamReferenceOption[]): ExamReferenceGroup[] {
  const groups: ExamReferenceGroup[] = [];
  for (const option of options) {
    const title = option.group?.trim() || null;
    const last = groups.at(-1);
    if (last && last.title === title) last.options.push(option);
    else groups.push({ title, options: [option] });
  }
  return groups;
}

export function examReferenceView(reference: ExamReferenceInput): ExamReferenceView {
  const options = reference.referenceOptions ?? [];
  const mainText = reference.referenceText?.trim() || null;
  const relevant = options.filter((option) => option.relevant);
  return {
    mainText,
    criterion: mainText ? reference.referenceCriterion?.trim() || null : null,
    pendingLabel: !mainText && isPending(reference.referenceSelection)
      ? pendingLabels[reference.referenceSelection]
      : null,
    inlineOptions: !mainText && relevant.length <= inlineLimit ? relevant : [],
    options,
    groups: groupOptions(options),
  };
}

/** O laudo trouxe alguma referência para o resultado, aplicada ou não. */
export function hasExamReference(reference: ExamReferenceInput): boolean {
  return Boolean(reference.referenceText?.trim()) || (reference.referenceOptions?.length ?? 0) > 0;
}

/**
 * Rótulo do resultado sem classificação: "Sem referência" quando o laudo não imprime faixa,
 * "Sem classificação" quando imprime e nenhuma pôde ser aplicada.
 */
export function unclassifiedLabel(reference: ExamReferenceInput): string {
  return hasExamReference(reference) ? "Sem classificação" : "Sem referência";
}

export function examResultStateLabel(
  state: ClinicalReferenceState,
  reference: ExamReferenceInput,
  classifiedLabel: (state: ClinicalReferenceState) => string,
): string {
  return state === "indeterminado" ? unclassifiedLabel(reference) : classifiedLabel(state);
}

export function optionLabel(option: ExamReferenceOption): string | null {
  return option.label?.trim() || option.group?.trim() || null;
}

export function referenceOptionsToggleLabel(count: number, expanded: boolean): string {
  return `${expanded ? "Ocultar" : "Ver"} as ${count} faixas do laudo`;
}

export type ExamReferenceNoticeKind = "pending" | "applied" | "mismatch";

/** Qual aviso mostrar sobre as faixas por sexo e idade; nulo quando o laudo confere com o cadastro. */
export function examReferenceNoticeKind(
  context: ExamReferenceContext | null | undefined,
): ExamReferenceNoticeKind | null {
  if (!context) return null;
  if (context.pendingCount > 0) return "pending";
  if (context.registrationApplied) return "applied";
  return context.patientMismatch ? "mismatch" : null;
}

export function pendingReferenceSentence(count: number): string {
  return `As faixas por sexo e idade não foram aplicadas a ${count} ${count === 1 ? "resultado" : "resultados"}.`;
}
