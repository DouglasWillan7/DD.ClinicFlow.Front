import type { ConsultationImportantPoint } from "../../transcription/importantPoints";

/**
 * Ordem de leitura dos temas no prontuário: o que pede cuidado vem primeiro, depois a queixa, o que
 * o paciente usa, o que foi decidido e, por fim, o contexto. Não é a ordem em que foi falado.
 */
const categoryOrder: readonly string[] = [
  "Alert",
  "Symptom",
  "Medication",
  "Conduct",
  "Exam",
  "Habit",
  "Guidance",
];

export interface ConsultationPointGroup {
  category: string;
  points: ConsultationImportantPoint[];
}

/**
 * Junta os pontos por tema, cada tema uma vez só. Dentro do tema fica a ordem recebida, que é a
 * da conversa. Tema que a web ainda não conhece vai para o fim, na ordem em que apareceu.
 */
export function groupConsultationPoints(points: ConsultationImportantPoint[]): ConsultationPointGroup[] {
  const groups = new Map<string, ConsultationImportantPoint[]>();
  for (const point of points) {
    const group = groups.get(point.category);
    if (group) group.push(point);
    else groups.set(point.category, [point]);
  }
  const rank = (category: string) => {
    const index = categoryOrder.indexOf(category);
    return index === -1 ? categoryOrder.length : index;
  };
  // O sort é estável: temas desconhecidos empatam e mantêm a ordem de chegada.
  return [...groups.entries()]
    .map(([category, items]) => ({ category, points: items }))
    .sort((left, right) => rank(left.category) - rank(right.category));
}
