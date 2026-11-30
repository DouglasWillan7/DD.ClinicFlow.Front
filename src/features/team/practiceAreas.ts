// Áreas de atuação médicas reconhecidas pela Resolução CFM nº 2.472/2026 (Portaria CME nº 1/2026,
// Lista B), na ordem do documento. A grafia segue a resolução, com "Auditoria médica" e "Medicina
// marítima e hiperbárica" em minúsculas como os demais itens.
export const medicalPracticeAreas: readonly string[] = [
  "Administração em saúde",
  "Alergia e imunologia pediátrica",
  "Angiorradiologia e cirurgia endovascular",
  "Atendimento ao queimado",
  "Auditoria médica",
  "Cardiointensivismo",
  "Cardiologia pediátrica",
  "Cirurgia bariátrica",
  "Cirurgia crânio-maxilo-facial",
  "Cirurgia do trauma",
  "Cirurgia videolaparoscópica",
  "Citopatologia",
  "Densitometria óssea",
  "Dor",
  "Ecocardiografia",
  "Ecografia vascular com doppler",
  "Eletrofisiologia clínica invasiva",
  "Emergência pediátrica",
  "Endocrinologia pediátrica",
  "Endoscopia digestiva",
  "Endoscopia ginecológica",
  "Endoscopia respiratória",
  "Ergometria",
  "Estimulação cardíaca eletrônica implantável",
  "Foniatria",
  "Gastroenterologia pediátrica",
  "Hansenologia",
  "Hematologia e hemoterapia pediátrica",
  "Hemodinâmica e cardiologia intervencionista",
  "Hepatologia",
  "Infectologia hospitalar",
  "Infectologia pediátrica",
  "Mamografia",
  "Medicina aeroespacial",
  "Medicina do adolescente",
  "Medicina do sono",
  "Medicina fetal",
  "Medicina intensiva pediátrica",
  "Medicina marítima e hiperbárica",
  "Medicina paliativa",
  "Medicina tropical",
  "Nefrologia pediátrica",
  "Neonatologia",
  "Neurofisiologia clínica",
  "Neurologia pediátrica",
  "Neurorradiologia",
  "Nutrição parenteral e enteral",
  "Nutrição parenteral e enteral pediátrica",
  "Nutrologia pediátrica",
  "Oncogenética",
  "Oncologia pediátrica",
  "Pneumologia pediátrica",
  "Psicogeriatria",
  "Psicoterapia",
  "Psiquiatria da infância e adolescência",
  "Psiquiatria forense",
  "Radiologia intervencionista e angiorradiologia",
  "Reprodução assistida",
  "Reumatologia pediátrica",
  "Sexologia",
  "Toxicologia médica",
  "Transplante de medula óssea",
  "Ultrassonografia em ginecologia e obstetrícia",
  "Ultrassonografia geral",
];

/** Limite da coluna `PracticeAreas` no backend; o texto gravado é a lista unida por vírgula. */
export const practiceAreasMaxLength = 500;

const separator = ", ";

function comparable(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

const canonicalByComparable = new Map(
  medicalPracticeAreas.map((area) => [comparable(area), area]),
);

/**
 * Lê o texto gravado como lista. O campo já foi texto livre: cada trecho entre vírgulas (ou ponto
 * e vírgula) vira um item, com a grafia do CFM quando bate com a lista ignorando caixa e acento,
 * e como foi escrito quando não bate, para não sumir ao salvar.
 */
export function parsePracticeAreas(text: string): string[] {
  const areas: string[] = [];
  const seen = new Set<string>();
  for (const piece of text.split(/[,;]/)) {
    const trimmed = piece.trim();
    if (!trimmed) continue;
    const key = comparable(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    areas.push(canonicalByComparable.get(key) ?? trimmed);
  }
  return areas;
}

export function serializePracticeAreas(areas: readonly string[]): string {
  return areas.join(separator);
}

/** Áreas da lista do CFM que ainda não foram escolhidas, na ordem da resolução. */
export function remainingPracticeAreas(chosen: readonly string[]): string[] {
  return medicalPracticeAreas.filter((area) => !chosen.includes(area));
}
