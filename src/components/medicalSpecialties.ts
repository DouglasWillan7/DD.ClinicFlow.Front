// Especialidades médicas reconhecidas pela Resolução CFM nº 2.472/2026 (Portaria CME nº 1/2026,
// Lista A), na grafia e na ordem do documento. Ficam de fora as denominações antigas que a busca
// de médicos do CFM ainda mostra para registros anteriores e as áreas de atuação (Lista B).
export const medicalSpecialties: readonly string[] = [
  "Acupuntura",
  "Alergia e imunologia",
  "Anestesiologia",
  "Angiologia",
  "Cardiologia",
  "Cirurgia cardiovascular",
  "Cirurgia da mão",
  "Cirurgia de cabeça e pescoço",
  "Cirurgia do aparelho digestivo",
  "Cirurgia geral",
  "Cirurgia oncológica",
  "Cirurgia pediátrica",
  "Cirurgia plástica",
  "Cirurgia torácica",
  "Cirurgia vascular",
  "Clínica médica",
  "Coloproctologia",
  "Dermatologia",
  "Endocrinologia e metabologia",
  "Endoscopia",
  "Gastroenterologia",
  "Genética médica",
  "Geriatria",
  "Ginecologia e obstetrícia",
  "Hematologia e hemoterapia",
  "Homeopatia",
  "Infectologia",
  "Mastologia",
  "Medicina de emergência",
  "Medicina de família e comunidade",
  "Medicina do trabalho",
  "Medicina do tráfego",
  "Medicina esportiva",
  "Medicina física e reabilitação",
  "Medicina intensiva",
  "Medicina legal e perícia médica",
  "Medicina nuclear",
  "Medicina preventiva e social",
  "Nefrologia",
  "Neurocirurgia",
  "Neurologia",
  "Nutrologia",
  "Oftalmologia",
  "Oncologia clínica",
  "Ortopedia e traumatologia",
  "Otorrinolaringologia",
  "Patologia",
  "Patologia clínica/medicina laboratorial",
  "Pediatria",
  "Pneumologia",
  "Psiquiatria",
  "Radiologia e diagnóstico por imagem",
  "Radioterapia",
  "Reumatologia",
  "Urologia",
];

/**
 * Opções do select de especialidade. Uma especialidade gravada antes desta lista (texto livre ou
 * nome que o CFM não reconhece mais) entra no topo: sem ela o select apareceria vazio e salvar o
 * formulário apagaria o valor sem aviso.
 */
export function specialtyOptions(saved?: string | null): readonly string[] {
  return saved?.trim() && !medicalSpecialties.includes(saved)
    ? [saved, ...medicalSpecialties]
    : medicalSpecialties;
}
