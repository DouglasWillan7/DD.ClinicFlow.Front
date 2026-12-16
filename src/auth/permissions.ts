import type { ClinicRole, UserRole } from "../api/types";

export type ClinicCapability =
  | "ViewSchedule"
  | "ManageSchedule"
  | "ConfigureDoctorSchedule"
  | "ManageAppointmentConfirmation"
  | "ManagePatientDemographics"
  | "PerformPatientCheckIn"
  | "PreparePatient"
  | "ReadClinicalRecord"
  | "WriteClinicalRecord"
  | "ReadExams"
  | "WriteExams"
  | "ReadAssessments"
  | "WriteAssessments"
  | "ReadPrescriptions"
  | "WritePrescriptions"
  | "ViewIssuedPrescriptions"
  | "ReadTranscription"
  | "WriteTranscription"
  | "ManageClinicMemberships"
  | "ManageHealthcarePlans"
  | "ManageClinicSettings"
  | "ReadAdministrativeAudit"
  | "ViewIndicators";

interface PermissionSubject {
  clinicRole?: ClinicRole;
  isAdmin?: boolean;
  userClinicId?: string;
  roles?: readonly UserRole[];
}

const roleLevel: Record<ClinicRole, number> = {
  Secretary: 1,
  Nurse: 2,
  Doctor: 3,
};

const minimumRole: Partial<Record<ClinicCapability, ClinicRole>> = {
  ViewSchedule: "Secretary",
  ManageSchedule: "Secretary",
  ManageAppointmentConfirmation: "Secretary",
  ManagePatientDemographics: "Secretary",
  PerformPatientCheckIn: "Nurse",
  PreparePatient: "Nurse",
  // Consultar e imprimir receita já emitida: toda a equipe. O conteúdo é decidido na API, pelo
  // vínculo do paciente com a clínica e pelo emissor ativo nela, quando quem lê não é médico.
  ViewIssuedPrescriptions: "Secretary",
  ReadClinicalRecord: "Doctor",
  WriteClinicalRecord: "Doctor",
  ReadExams: "Doctor",
  WriteExams: "Doctor",
  ReadAssessments: "Doctor",
  WriteAssessments: "Doctor",
  ReadPrescriptions: "Doctor",
  WritePrescriptions: "Doctor",
  ReadTranscription: "Doctor",
  WriteTranscription: "Doctor",
};

const administrativeCapabilities = new Set<ClinicCapability>([
  "ManageClinicMemberships",
  "ManageHealthcarePlans",
  "ManageClinicSettings",
  "ReadAdministrativeAudit",
]);

/** Resolve uma capacidade somente a partir do vínculo contextual validado. */
export function can(
  subject: PermissionSubject | null | undefined,
  capability: ClinicCapability,
) {
  if (!subject) return false;

  if (!subject.userClinicId || !subject.clinicRole) return false;
  const role = subject.clinicRole;
  const isAdmin = subject.isAdmin ?? false;

  // Capacidades só da web: a API decide dentro do caso de uso (médico vê o próprio,
  // administração vê a clínica) e não tem uma capacidade com esse nome.
  if (capability === "ConfigureDoctorSchedule" || capability === "ViewIndicators") {
    return isAdmin || role === "Doctor";
  }
  if (administrativeCapabilities.has(capability)) return isAdmin;
  const requiredRole = minimumRole[capability];
  return Boolean(role && requiredRole && roleLevel[role] >= roleLevel[requiredRole]);
}

/**
 * Alcance de agenda: o médico vê e opera somente a própria agenda, mesmo sendo
 * administrador; secretaria e enfermagem alcançam todos os médicos da clínica.
 * As capacidades dizem se a pessoa opera agenda; isto diz a de quem. Espelha
 * `AppointmentDoctorScope` no backend, que é quem de fato barra o acesso.
 */
export function isLimitedToOwnSchedule(
  subject: PermissionSubject | null | undefined,
) {
  return subject?.clinicRole === "Doctor";
}

/**
 * Quem atende como médico na clínica do contexto tem agenda e convênios próprios, que
 * são as abas de médico em Meu perfil. Administrar a clínica não basta.
 */
export function actsAsDoctor(subject: PermissionSubject | null | undefined) {
  return subject?.clinicRole === "Doctor";
}

/**
 * De quem a pessoa configura a disponibilidade: a administração alcança todos
 * os médicos da clínica; o médico sem administração, só a própria agenda.
 */
export function doctorScheduleScope(
  subject: PermissionSubject | null | undefined,
): "clinic" | "own" | "none" {
  if (!can(subject, "ConfigureDoctorSchedule")) return "none";
  return subject?.isAdmin ? "clinic" : "own";
}

/**
 * De quem a pessoa vê os indicadores: a administração alcança a clínica inteira e
 * cada médico; o médico sem administração, só os próprios números. Espelha a regra
 * de `GET /indicators`, que é quem de fato barra o acesso.
 */
export function indicatorsScope(
  subject: PermissionSubject | null | undefined,
): "clinic" | "own" | "none" {
  if (!can(subject, "ViewIndicators")) return "none";
  return subject?.isAdmin ? "clinic" : "own";
}

export function getAppStart(subject: PermissionSubject | null | undefined) {
  return can(subject, "ReadClinicalRecord") ? "/app/inicio" : "/app/agenda";
}

export function requiredCapabilityForAppPath(
  path: string,
): ClinicCapability | undefined {
  const pathname = path.split("?")[0];

  if (pathname === "/app/pacientes" || pathname === "/app/pacientes/novo") {
    return "ManagePatientDemographics";
  }
  if (/^\/app\/pacientes\/[^/]+\/editar$/i.test(pathname)) {
    return "ManagePatientDemographics";
  }
  if (/^\/app\/pacientes\/[^/]+\/avaliacoes$/i.test(pathname)) {
    return "ReadAssessments";
  }
  if (/^\/app\/pacientes\/[^/]+\/exames$/i.test(pathname)) {
    return "ReadExams";
  }
  if (/^\/app\/pacientes\/[^/]+\/receitas$/i.test(pathname)) {
    return "ViewIssuedPrescriptions";
  }
  if (/^\/app\/pacientes\/[^/]+\/atendimentos$/i.test(pathname)) {
    return "ReadClinicalRecord";
  }
  if (/^\/app\/pacientes\/[^/]+$/i.test(pathname)) {
    return "ReadClinicalRecord";
  }
  if (/^\/app\/consultas\/[^/]+$/i.test(pathname)) {
    return "ReadTranscription";
  }
  if (/^\/app\/equipe(?:\/.*)?$/i.test(pathname)) {
    return "ManageClinicMemberships";
  }
  if (
    pathname === "/app/configuracoes/clinica" ||
    pathname === "/app/configuracoes/clinica/dados" ||
    // Convênios, WhatsApp e Receituário são seções da configuração da clínica: só o
    // administrador configura.
    pathname === "/app/configuracoes/clinica/convenios" ||
    pathname === "/app/configuracoes/clinica/whatsapp" ||
    pathname === "/app/configuracoes/clinica/receituario"
  ) {
    return "ManageClinicSettings";
  }
  if (pathname === "/app/configuracoes/agenda") {
    return "ConfigureDoctorSchedule";
  }
  if (pathname === "/app/indicadores") return "ViewIndicators";
  if (pathname === "/app/inicio") return "ReadClinicalRecord";
  if (pathname === "/app/agenda/nova") return "ManageSchedule";
  if (pathname === "/app/agenda") return "ViewSchedule";
  return undefined;
}

export function canAccessAppPath(
  subject: PermissionSubject | null | undefined,
  path: string,
) {
  const capability = requiredCapabilityForAppPath(path);
  return capability ? can(subject, capability) : true;
}
