import type { BodyAssessment } from "../../api/types";

/** A API já devolve o histórico ordenado; reordenar aqui mantém a tela correta se isso mudar. */
export function sortByDateDesc(assessments: BodyAssessment[]) {
  return [...assessments].sort((a, b) => b.assessedOn.localeCompare(a.assessedOn));
}

/** Da mais antiga para a mais recente — ordem do eixo X dos gráficos. */
export function sortByDateAsc(assessments: BodyAssessment[]) {
  return [...assessments].sort((a, b) => a.assessedOn.localeCompare(b.assessedOn));
}

export function latestAssessment(assessments: BodyAssessment[]) {
  return sortByDateDesc(assessments)[0] ?? null;
}

export function measurementValue(
  assessment: BodyAssessment | null,
  parameterId: string | null,
): number | null {
  if (!parameterId) return null;
  return assessment?.measurements.find((m) => m.parameterId === parameterId)?.value ?? null;
}

/** Valor mais recente de um parâmetro no histórico. Para a altura é a mesma regra de
 * carry-forward do backend: quem só pesou continua com o IMC calculado. */
export function latestValue(
  assessments: BodyAssessment[],
  parameterId: string | null,
): number | null {
  for (const assessment of sortByDateDesc(assessments)) {
    const value = measurementValue(assessment, parameterId);
    if (value !== null) return value;
  }
  return null;
}
