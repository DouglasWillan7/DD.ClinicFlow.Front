export type ClinicRole = "Secretary" | "Nurse" | "Doctor";
export type UserRole = "Admin" | ClinicRole;
export type ClinicPlan = "Solo" | "Clinic";
export type BloodType =
  | "APositive"
  | "ANegative"
  | "BPositive"
  | "BNegative"
  | "ABPositive"
  | "ABNegative"
  | "OPositive"
  | "ONegative";
export type ScheduleDay =
  | "Sunday"
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday";
export type AppointmentType = "InPerson" | "Teleconsultation";
export type AvailabilityDayStatus = "Available" | "NoSchedule" | "Blocked" | "Full";

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAtUtc: string;
}

export interface AuthResponse {
  userId: string;
  email: string;
  clinicId: string;
  roles: UserRole[];
  tokens: TokenPair;
  name: string | null;
  userClinicId: string;
  clinicName: string;
  clinicRole: ClinicRole;
  isAdmin: boolean;
  phone: string;
  /** Opções seguras conhecidas no login; não contêm documento ou contatos. */
  availableClinics: AuthV2ClinicOption[];
}

export interface AuthV2LoginRequest {
  countryCode: string;
  documentType: string;
  document: string;
  password: string;
  rememberConnection: boolean;
}

export interface RegisterClinicOwnerRequest {
  countryCode: string;
  documentType: string;
  document: string;
  name: string;
  email: string;
  phone: string;
  password: string;
  plan: ClinicPlan;
  clinicName: string;
  clinicRegistrationCountryCode: string;
  clinicRegistrationType: string;
  clinicRegistrationNumber: string;
  /** Texto livre anterior; o cadastro manda o endereço em `clinicAddressDetails`. */
  clinicAddress: string | null;
  clinicAddressDetails: ClinicAddressDetails | null;
  professionalAuthority: string;
  professionalRegistrationNumber: string;
  professionalRegistrationRegion: string | null;
  professionalRegistrationCountryCode: string;
  specialty: string | null;
  /** Registro de Qualificação de Especialista: só números, opcional. */
  rqe: string | null;
  defaultAppointmentDurationMinutes: number;
  termsAccepted: boolean;
  termsVersion: string;
}

export interface AuthV2User {
  id: string;
  name: string;
}

export interface AuthV2ClinicContext {
  userClinicId: string;
  clinicId: string;
  clinicName: string;
  role: ClinicRole;
  isAdmin: boolean;
  email: string;
  phone: string;
}

export interface AuthV2ClinicOption {
  userClinicId: string;
  clinicId: string;
  clinicName: string;
  role: ClinicRole;
  isAdmin: boolean;
}

export interface AuthV2Authenticated {
  kind: "authenticated";
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAtUtc: string;
  user: AuthV2User;
  clinicContext: AuthV2ClinicContext;
}

export interface AuthV2ClinicSelectionRequired {
  kind: "clinic_selection_required";
  selectionToken: string;
  expiresAtUtc: string;
  clinics: AuthV2ClinicOption[];
}

export type AuthV2LoginOutcome =
  | AuthV2Authenticated
  | AuthV2ClinicSelectionRequired;

export type ClinicMembershipInvitationStatus =
  | "Queued"
  | "Sent"
  | "Retrying"
  | "Failed"
  | "Expired"
  | "Cancelled"
  | "Accepted";

export type ClinicMembershipInvitationMode =
  | "SetInitialPassword"
  | "AuthenticateExistingAccount"
  | "Accepted"
  | "Expired"
  | "Cancelled";

export type ClinicMembershipInvitationAcceptanceOutcome =
  | "Accepted"
  | "AlreadyAccepted";

export interface ClinicMembershipInvitationSummary {
  status: ClinicMembershipInvitationStatus;
  destinationMasked: string;
  attemptNumber: number;
  issuedAtUtc: string;
  expiresAtUtc: string;
  retryAtUtc: string | null;
}

export interface ClinicMembershipInvitationPublicView {
  clinicName: string;
  inviteeName: string;
  role: ClinicRole;
  emailMasked: string;
  expiresAtUtc: string;
  mode: ClinicMembershipInvitationMode;
}

export interface ClinicMembershipInvitationAcceptance {
  outcome: ClinicMembershipInvitationAcceptanceOutcome;
  session: AuthV2Authenticated | null;
}

export interface AccountRecoveryDestination {
  kind: "email" | "sms";
  masked: string;
  selection: string;
}

export interface AccountRecoveryOptions {
  destinations: AccountRecoveryDestination[];
  supportRequired: boolean;
}

export type AccountRecoveryIdentity = Pick<
  AuthV2LoginRequest,
  "countryCode" | "documentType" | "document"
>;

/** Endereço da clínica em campos. No Brasil, `postalCode` é o CEP (00000-000) e `state` a UF. */
export interface ClinicAddressDetails {
  countryCode: string;
  postalCode: string;
  street: string;
  number: string;
  complement: string | null;
  neighborhood: string | null;
  city: string;
  state: string;
}

export interface Clinic {
  id: string;
  name: string;
  timeZoneId: string;
  phone: string | null;
  /** Endereço numa linha, pronto para exibir: derivado dos campos ou o texto livre anterior. */
  address: string | null;
  /** Nulo (ou ausente, em resposta antiga em cache) enquanto a clínica só tem o texto livre. */
  addressDetails?: ClinicAddressDetails | null;
  plan: ClinicPlan;
  subscriptionStatus: "Active" | "Suspended" | "Canceled";
  maxDoctors: number | null;
  createdAtUtc: string;
  /** Opção do administrador; ausente em respostas antigas guardadas em cache (vale como ligada). */
  aiExamAnalysisEnabled?: boolean;
}

export interface Member {
  userClinicId: string;
  userId: string;
  displayName: string;
  role: ClinicRole;
  isAdmin: boolean;
  specialty: string | null;
  defaultAppointmentDurationMinutes: number | null;
  /** Só para médicos; ausente em respostas antigas guardadas em cache. */
  healthcarePlanMode?: HealthcarePlanMode | null;
  effectiveHealthcarePlanCount?: number | null;
}

export type UserClinicStatus = "Pending" | "Active" | "Suspended" | "Inactive";
export type AppointmentDurationSource = "Configured";

export interface DoctorMembershipProfile {
  professionalAuthority: string | null;
  professionalRegistrationNumber: string | null;
  professionalRegistrationRegion: string | null;
  professionalRegistrationCountryCode: string | null;
  specialty: string | null;
  /** Registro de Qualificação de Especialista, referente a `specialty`. */
  rqe: string | null;
  practiceAreas: string | null;
  bio: string | null;
  defaultAppointmentDurationMinutes: number | null;
}

/** Vínculo contextual retornado pela administração de equipe v2. */
export interface ClinicMember {
  userClinicId: string;
  userId: string;
  clinicId: string;
  displayName: string | null;
  /**
   * Identificação do cadastro, só nas respostas da administração de vínculos. `document` é o
   * documento inteiro, como foi cadastrado; uma API anterior a ele manda só `documentMasked`
   * (parte escondida), e uma anterior aos dois não manda nenhum destes campos.
   */
  documentCountryCode?: string;
  documentType?: string;
  document?: string;
  documentMasked?: string;
  status: UserClinicStatus;
  role: ClinicRole;
  isAdmin: boolean;
  isOwner: boolean;
  email: string | null;
  phone: string | null;
  emailConfirmedAtUtc: string | null;
  phoneConfirmedAtUtc: string | null;
  doctorProfile: DoctorMembershipProfile | null;
  defaultAppointmentDurationSource: AppointmentDurationSource | null;
  sessionVersion: number;
  createdAtUtc: string;
  updatedAtUtc: string;
  invitation?: ClinicMembershipInvitationSummary | null;
  /**
   * Preenchido quando a pessoa tem foto; a imagem vem de
   * `GET /clinics/{id}/members/{userClinicId}/photo`. Ausente em API anterior ao campo.
   */
  photoUpdatedAtUtc?: string | null;
}

export interface HealthcarePlan {
  id: string;
  name: string;
}

/** Convênios aceitos pela clínica e, entre eles, os do padrão herdado pelos médicos. */
export interface ClinicHealthcarePlans {
  healthcarePlanIds: string[];
  defaultHealthcarePlanIds: string[];
}

export type HealthcarePlanMode = "ClinicDefault" | "Custom";

/** `healthcarePlanIds` é a lista efetiva: o padrão da clínica ou a lista própria. */
export interface UserClinicHealthcarePlans {
  userClinicId: string;
  mode: HealthcarePlanMode;
  healthcarePlanIds: string[];
}

/** Prévia de uma troca nos convênios da clínica: quem deixa de atender cada um. */
export interface ClinicHealthcarePlansImpact {
  removals: Array<{
    healthcarePlanId: string;
    doctors: Array<{
      userClinicId: string;
      displayName: string;
      mode: HealthcarePlanMode;
    }>;
  }>;
}

export interface OnboardingStep {
  code: string;
  label: string;
  path: string;
  completed: boolean;
  blocked: boolean;
}

export interface OnboardingStatus {
  completed: boolean;
  completedCount: number;
  totalCount: number;
  steps: OnboardingStep[];
}

export interface CurrentUser {
  userId: string;
  email: string;
  phone: string;
  name: string;
  role: ClinicRole;
  isAdmin: boolean;
  medicalLicense: string | null;
  medicalLicenseState: string | null;
  /** País do registro profissional. Ausente em API anterior ao campo: a tela trata como Brasil. */
  medicalLicenseCountryCode?: string | null;
  specialty: string | null;
  rqe: string | null;
  /** Preenchido quando a pessoa tem foto; a imagem vem de `GET /users/me/photo`. */
  photoUpdatedAtUtc?: string | null;
}

export type AppointmentStatus =
  | "AwaitingPatientAction"
  | "Confirmed"
  | "AccessRequired"
  | "InProgress"
  | "Completed"
  | "Cancelled"
  | "NoShow";

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  doctorUserId: string;
  startUtc: string;
  endUtc: string;
  type: AppointmentType;
  status: AppointmentStatus;
  notes: string | null;
  createdAtUtc: string;
  healthcarePlanId?: string | null;
  checkInAtUtc?: string | null;
  actualStartUtc?: string | null;
  actualEndUtc?: string | null;
  version?: number;
  /**
   * Quando o paciente respondeu ao lembrete que vai comparecer. Independe do estado: uma
   * consulta `Confirmed` (com autorização de dados) pode ainda não ter a presença confirmada.
   */
  attendanceConfirmedAtUtc?: string | null;
}

export type PatientActionType =
  | "AppointmentWithDataSharing"
  | "DoctorAccess";
export type PatientActionStatus =
  | "Pending"
  | "Completed"
  | "Declined"
  | "Expired"
  | "Cancelled";
export type PatientActionCompletionMethod =
  | "StaffToken"
  | "PatientLink"
  | "AuthenticatedPortal";
export type ChallengeType = "Token" | "Link" | "AuthenticatedAction";
export type ChallengeChannel =
  | "Push"
  | "WhatsApp"
  | "Sms"
  | "Email"
  | "Portal";
export type ChallengeStatus =
  | "Issued"
  | "Sent"
  | "Used"
  | "Expired"
  | "Cancelled";

export interface PatientActionChallengeView {
  challengeId: string;
  type: ChallengeType;
  channel: ChallengeChannel;
  destinationMasked?: string | null;
  status: ChallengeStatus;
  attemptNumber: number;
  expiresAtUtc: string;
  retryAtUtc: string | null;
}

export interface PatientActionStatusView {
  actionId: string;
  actionType: PatientActionType;
  status: PatientActionStatus;
  requestedAtUtc: string;
  expiresAtUtc: string;
  completedAtUtc: string | null;
  completionMethod: PatientActionCompletionMethod | null;
  latestChallenge: PatientActionChallengeView | null;
}

export interface DoctorAccessStatusView {
  doctorUserId: string;
  doctorName: string;
  hasActiveAccess: boolean;
  latestAction: PatientActionStatusView | null;
}

export interface PatientActionPublicSnapshot {
  action?: string;
  clinicName?: string;
  doctorName?: string;
  scheduledStartUtc?: string;
  scheduledEndUtc?: string;
  timeZoneId?: string;
  sharedData?: string[];
  dataSharing?: string;
  [key: string]: unknown;
}

export interface PatientActionPublicView {
  actionType: PatientActionType;
  status: PatientActionStatus;
  termsVersion: string;
  snapshot: PatientActionPublicSnapshot;
  requestedAtUtc: string;
  expiresAtUtc: string;
  challengeStatus: ChallengeStatus;
}

export type AppointmentAttendanceState =
  | "AwaitingResponse"
  | "Confirmed"
  | "Cancelled"
  | "Closed";

/** Página pública aberta pelo link dos lembretes de consulta: sem identificadores nem dados do paciente. */
export interface AppointmentAttendancePublicView {
  state: AppointmentAttendanceState;
  canConfirm: boolean;
  canDecline: boolean;
  clinicName: string;
  doctorName: string;
  doctorSpecialty: string | null;
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  timeZoneId: string;
  clinicAddress: string | null;
  type: AppointmentType;
}

export type TranscriptionSessionStatus = "Starting" | "Recording" | "Paused" | "StopRequested" | "Draining" | "Recovering" | "Completed" | "Failed";
export type TranscriptSpeakerRole = "Unknown" | "Doctor" | "Patient";
export interface TranscriptionSession {
  id: string; appointmentId: string; startedAtUtc: string; endedAtUtc: string | null;
  status: TranscriptionSessionStatus; lastAudioSequence: number; isDegraded: boolean;
  /**
   * Ponto da consulta em que o áudio recebido termina. Só vem na resposta de iniciar a
   * transcrição: é de onde uma captura nova continua, junto com `lastAudioSequence`.
   */
  resumeOffsetMs?: number;
}
export interface TranscriptSegment {
  id: string; sequence: number; providerStreamNumber: number; providerSpeakerTag: number | null;
  speakerRole: TranscriptSpeakerRole; startTimeMs: number; endTimeMs: number; text: string;
}
export interface ConsultationTranscript { session: TranscriptionSession | null; segments: TranscriptSegment[]; }

/** Quem lê a nota além de quem a escreveu; nenhuma das duas chega à secretaria ou à enfermagem. */
export type ConsultationNoteVisibility = "Public" | "Private";

/**
 * Consulta como aparece na aba Atendimentos (GET /consultations/patients/{id}). As próprias vêm em
 * qualquer estado; as de colegas, só depois de realizadas. Traz o que o detalhe mostra porque a
 * consulta de um colega não é alcançável por GET /appointments/{id}.
 */
export interface PatientConsultation {
  appointmentId: string;
  patientId: string;
  doctorUserId: string;
  doctorName: string;
  isOwn: boolean;
  startUtc: string;
  endUtc: string;
  type: AppointmentType;
  status: AppointmentStatus;
  healthcarePlanName: string | null;
  schedulingNotes: string | null;
  checkInAtUtc: string | null;
  actualStartUtc: string | null;
  actualEndUtc: string | null;
  /** Resumo do registro, para a lista dizer o que ficou sem abrir cada atendimento. */
  hasTranscript: boolean;
  hasManualRecord: boolean;
  savedPointsCount: number;
  /** Só as notas que quem pede pode ler: as públicas e as próprias privadas. */
  notesCount: number;
}

export interface PatientConsultationList {
  items: PatientConsultation[];
}

export interface ConsultationNote {
  id: string;
  authorUserId: string;
  visibility: ConsultationNoteVisibility;
  text: string;
  /** Escrita depois de o atendimento ser finalizado; não pode ser alterada. */
  addedAfterCompletion: boolean;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  canEdit: boolean;
}

/** GET /consultations/{appointmentId}/record: evolução manual e as notas que quem pede pode ler. */
export interface ConsultationRecord {
  appointmentId: string;
  manualText: string;
  manualTextUpdatedAtUtc: string | null;
  notes: ConsultationNote[];
  capabilities: {
    canEditRecord: boolean;
    canAddNotes: boolean;
  };
}

export interface SaveConsultationNoteRequest {
  text: string;
  visibility: ConsultationNoteVisibility;
}

export interface TranscriptionAvailability {
  available: boolean;
}
export interface TranscriptionEvent {
  sessionId: string; segmentId: string | null; sequence: number; streamNumber: number; speakerTag: number | null;
  speakerRole: TranscriptSpeakerRole; startTimeMs: number; endTimeMs: number; text: string; isFinal: boolean;
}

export type SexForClinicalUse = "Feminino" | "Masculino";

/** Projeção operacional mínima devolvida por GET /patients/{id}. */
export interface PatientDemographic {
  id: string;
  name: string;
  phone: string;
  birthDate: string | null;
  isActive: boolean;
  /**
   * Preenchido quando o paciente tem foto; a imagem vem de `GET /patients/{id}/photo`. Serve
   * de versão: muda a cada troca. Ausente em API anterior ao campo e na consulta por documento.
   */
  photoUpdatedAtUtc?: string | null;
}

/** Cadastro completo usado somente por contratos que autorizam esses dados. */
export interface Patient extends PatientDemographic {
  documentCountryCode: string;
  documentType: string;
  document: string;
  medicalRecordNumber: number;
  bloodType: BloodType | null;
  sexForClinicalUse: SexForClinicalUse | null;
  email: string | null;
  notes: string | null;
  createdAtUtc: string;
}

/**
 * Resultado de POST /patients/lookup, a primeira etapa do cadastro.
 * `NotFound`: ninguém tem o documento. `AlreadyLinked`: já é paciente desta clínica.
 * `Found`: existe no cadastro global e ainda não tem vínculo com esta clínica.
 */
export type PatientDocumentLookupStatus = "NotFound" | "AlreadyLinked" | "Found";

/** Cadastro existente exibido para a recepção confirmar antes de vincular. */
export interface ExistingPatientPreview extends PatientDemographic {
  email: string | null;
  bloodType: BloodType | null;
  sexForClinicalUse: SexForClinicalUse | null;
  notes: string | null;
}

export interface PatientDocumentLookup {
  status: PatientDocumentLookupStatus;
  patientId: string | null;
  patient: ExistingPatientPreview | null;
}

export type PatientSituation =
  | "EmAcompanhamento"
  | "NovoPaciente"
  | "Inativo";

/** Compartilhamento do paciente com o médico logado (`PatientSharingStatus` no backend). */
export type PatientSharingStatus = "Shared" | "AwaitingPatient" | "NotShared";

/** Projeção operacional de GET /patients para listagem e agendamento. */
export interface PatientListItem extends PatientDemographic {
  lastAppointmentUtc: string | null;
  nextAppointmentUtc: string | null;
  nextAppointmentType: AppointmentType | null;
  situation: PatientSituation;
  /** Só vem para sessão de médico; nulo para secretaria, enfermagem e administração. */
  sharingStatus?: PatientSharingStatus | null;
}

/** Sentido em que a variação entre duas avaliações é boa notícia; `None` não indica nenhum. */
export type FavorableChange = "None" | "Decrease" | "Increase";

/** Padrão do sistema, sugestão por especialidade ou criado por um médico. */
export type AssessmentParameterOrigin = "Default" | "Library" | "Custom";

/**
 * Uma grandeza acompanhada na avaliação física. `code` identifica os parâmetros do catálogo
 * (nulo nos criados); `hasMeasurements` diz se já há medição dele na clínica, o que trava a
 * unidade e as casas decimais de um parâmetro criado e impede tirá-lo da lista de vez.
 */
export interface AssessmentParameter {
  id: string;
  code: string | null;
  name: string;
  unit: string;
  decimals: number;
  min: number | null;
  max: number | null;
  favorable: FavorableChange;
  origin: AssessmentParameterOrigin;
  group: string | null;
  hasMeasurements: boolean;
}

/**
 * A lista de parâmetros do médico na clínica. `inUse` vem na ordem dos campos e das colunas;
 * `others` são os criados por colegas, que só aparecem quando o paciente tem medição deles.
 */
export interface AssessmentParameterSet {
  inUse: AssessmentParameter[];
  hidden: AssessmentParameter[];
  suggestions: AssessmentParameter[];
  others: AssessmentParameter[];
}

export interface SaveAssessmentParameterPayload {
  name: string;
  unit: string;
  decimals: number;
  min: number | null;
  max: number | null;
  favorable: FavorableChange;
}

/** Nome, unidade e faixa não vêm na medida: são do parâmetro (`GET /assessments/parameters`). */
export interface BodyMeasurement {
  parameterId: string;
  value: number;
}

/** Uma avaliação = uma data + as grandezas medidas naquele dia. */
export interface BodyAssessment {
  id: string;
  patientId: string;
  assessedOn: string;
  createdAtUtc: string;
  measurements: BodyMeasurement[];
  /** kg/m² derivado pelo backend a partir de peso e altura; nulo quando falta um dos dois. */
  bmi: number | null;
}

/** Trafega em inglês; a tela mostra "Emitida" / "Cancelada" (`prescriptionQueries.ts`). */
export type PrescriptionStatus = "Issued" | "Cancelled";

/**
 * Receita emitida. Não existe rascunho nem edição: o conteúdo é imutável e a
 * única mudança possível é o cancelamento, que preserva o registro no histórico.
 */
export interface Prescription {
  id: string;
  patientId: string;
  /** Texto livre; as quebras de linha fazem parte do conteúdo. */
  content: string;
  status: PrescriptionStatus;
  version: number;
  issuedAtUtc: string;
  issuedByUserId: string;
  /** Fotografia do emissor no momento da emissão. */
  issuedByName: string;
  /** Ex.: "CRM-SP 123456"; nulo quando o vínculo não tem registro profissional. */
  issuedByRegistration: string | null;
  cancelledAtUtc: string | null;
  cancelledByUserId: string | null;
  capabilities: { canCancel: boolean };
}

/** Lista do paciente, mais recentes primeiro. */
export interface PrescriptionList {
  items: Prescription[];
  capabilities: { canIssue: boolean };
}

export interface IssuePrescriptionRequest {
  content: string;
}

export interface CancelPrescriptionRequest {
  expectedVersion: number;
}

/*
 * Receituário da clínica: cabeçalho e rodapé desenhados sobre a folha A4 da receita.
 * Medidas em milímetros a partir do canto superior esquerdo da área; enums em inglês,
 * com rótulos em pt-BR em `prescription-template/templateModel.ts`.
 */
export type TemplateZone = "Header" | "Footer";
export type TemplateElementKind = "Text" | "Image" | "Line";
export type TemplateFontFamily = "Lato" | "Lora";
export type TemplateTextAlign = "Left" | "Center" | "Right";

export interface PrescriptionTemplateElement {
  /** Gerado pelo cliente; único no desenho, até 40 caracteres. */
  id: string;
  zone: TemplateZone;
  kind: TemplateElementKind;
  xMm: number;
  yMm: number;
  widthMm: number;
  /** Só imagem. */
  heightMm: number | null;
  /** Só texto: até 300 caracteres, com campos como `{{clinic.name}}`. */
  text: string | null;
  fontFamily: TemplateFontFamily | null;
  /** Só texto: de 6 a 36 pt. */
  fontSizePt: number | null;
  bold: boolean;
  italic: boolean;
  /** Texto e linha: "#rrggbb". */
  colorHex: string | null;
  align: TemplateTextAlign | null;
  /** Só linha: de 0,25 a 8 pt. */
  thicknessPt: number | null;
  /** Só imagem: id devolvido pelo envio. */
  imageId: string | null;
}

/**
 * Margens do corpo da receita (título, paciente, texto, data e assinatura), em mm. Esquerda
 * e direita contam da borda da folha; acima e abaixo, do fim do cabeçalho e do começo do rodapé.
 */
export interface PrescriptionContentMargins {
  contentMarginLeftMm: number;
  contentMarginRightMm: number;
  contentMarginTopMm: number;
  contentMarginBottomMm: number;
}

/** Desenho sem metadados: corpo da prévia e base do salvar. */
export interface PrescriptionTemplateLayout extends PrescriptionContentMargins {
  headerHeightMm: number;
  footerHeightMm: number;
  elements: PrescriptionTemplateElement[];
}

/**
 * `GET /clinics/prescription-template`; 404 quando a clínica usa o cabeçalho padrão. As margens
 * podem faltar numa API anterior a essa opção; o editor assume as padrão.
 */
export interface PrescriptionTemplate extends Partial<PrescriptionContentMargins> {
  headerHeightMm: number;
  footerHeightMm: number;
  elements: PrescriptionTemplateElement[];
  version: number;
  updatedAtUtc: string;
}

export interface SavePrescriptionTemplateRequest extends PrescriptionTemplateLayout {
  /** `null` quando a clínica ainda não tem receituário. */
  expectedVersion: number | null;
}

export interface PrescriptionTemplateImageUpload {
  id: string;
  contentType: string;
  sizeBytes: number;
}

export type ExamStatus =
  | "Pendente"
  | "Processando"
  | "Em revisão"
  | "Validado"
  | "Falhou"
  | "Cancelado"
  /** `Anexado` no backend: documento guardado, sem análise por IA. */
  | "Sem análise";

/** Por que um documento está guardado sem análise por IA. */
export type ExamAnalysisHold = "NaoSolicitada" | "Indisponivel";

/** Espelha `ExamAnalysisUnavailableReason` do backend; nunca vai cru para a tela. */
export type ExamAnalysisUnavailableReason =
  | "Desabilitada"
  | "NaoConfigurada"
  | "DesabilitadaPelaClinica"
  | "SemCreditos"
  | "CredencialRecusada";

export interface ExamAnalysisAvailability {
  available: boolean;
  reason: ExamAnalysisUnavailableReason | null;
}

export type ExamCategory =
  | "Não classificado"
  | "Laboratório"
  | "Imagem"
  | "Endoscopia"
  | "Cardiologia";

export type ExamSource =
  | "Paciente"
  | "Clínica"
  | "Público"
  | "Legado"
  | "Origem não informada";
export type ExamRevisionStatus = "Rascunho" | "Validada";
export type ClinicalReferenceState =
  | "normal"
  | "elevado"
  | "baixo"
  | "limítrofe"
  | "indeterminado";

/** O que a API concluiu ao escolher a faixa de referência de um resultado. */
export type ExamReferenceSelection =
  | "aplicada"
  | "condicional"
  | "divergente"
  | "sem-contexto"
  | "indefinida";

/** Uma faixa de referência como o laudo imprime: cabeçalho, rótulo da linha e a faixa. */
export interface ExamReferenceOption {
  group: string | null;
  label: string | null;
  rangeText: string;
  /** A faixa usada para classificar o resultado. */
  applied: boolean;
  /** Serve ao paciente, mas depende de algo que o cadastro não informa. */
  relevant: boolean;
}

/** Faixas por sexo e idade de um laudo cujos dados do paciente divergem do cadastro. */
export interface ExamReferenceContext {
  patientMismatch: boolean;
  /** Resultados que ficaram sem faixa por causa da divergência. */
  pendingCount: number;
  registrationApplied: boolean;
}

/**
 * Campos da faixa de referência. Opcionais porque API e web implantam separadamente, e exame
 * processado antes deles tem só `referenceText`.
 */
export interface ExamReferenceFields {
  referenceCriterion?: string | null;
  referenceSelection?: ExamReferenceSelection | null;
  referenceOptions?: ExamReferenceOption[] | null;
}

export interface ExamListFilters {
  search: string;
  statuses: ExamStatus[];
  categories: ExamCategory[];
  includeCancelled: boolean;
}

export interface PatientExamCapabilities {
  canAttachDocument: boolean;
}

export interface PatientExamPage {
  items: PatientExamSummary[];
  nextCursor: string | null;
  capabilities: PatientExamCapabilities;
}

export interface PatientExamSummary {
  id: string;
  patientId: string;
  name: string;
  category: ExamCategory;
  status: ExamStatus;
  version: number;
  hasDocument: boolean;
  averageConfidence: number | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface PatientExamDocument {
  fileName: string;
  contentType: "application/pdf";
  sizeBytes: number;
  source: ExamSource;
  createdAtUtc: string;
  processingAttempts: number;
}

export interface PatientExamDetailCapabilities {
  canReprocess: boolean;
  canDiscardFailedExam: boolean;
  canDiscardExam: boolean;
  canOpenCorrection: boolean;
  canEditRevision: boolean;
  canClassify: boolean;
  canValidate: boolean;
  /** Pedir a análise por IA de um documento que foi só guardado. */
  canRequestAnalysis: boolean;
}

export interface PatientExamStructuredResult extends ExamReferenceFields {
  id: string;
  order: number;
  catalogCode: string | null;
  name: string;
  numericValue: number | null;
  textValue: string | null;
  unit: string | null;
  referenceText: string | null;
  outOfRangeSuggestion: boolean | null;
  confidence: number | null;
  referenceLowerBound: number | null;
  referenceUpperBound: number | null;
  referenceState: ClinicalReferenceState;
  /**
   * Material da amostra como impresso no laudo (Soro, Urina...). Opcional porque API e web
   * implantam separadamente: uma API anterior não o envia. Ao salvar, texto vazio limpa o
   * material e campo ausente mantém o que estava gravado.
   */
  material?: string | null;
}

export interface PatientExamRevisionMetadata {
  collectedAtLocal: string | null;
  issuedOn: string | null;
  requesterName: string | null;
  requesterRegistration: string | null;
}

export interface PatientExamNarrativeSection {
  id: string;
  order: number;
  title: string;
  text: string;
  confidence: number | null;
}

export interface PatientExamStructuredFinding {
  id: string;
  order: number;
  key: string;
  value: string;
  confidence: number | null;
}

export interface PatientExamExtractionIssue {
  id: string;
  structuredResultId: string | null;
  page: number | null;
  field: string;
  reason: string;
}

export interface PatientExamRevision {
  id: string;
  number: number;
  status: ExamRevisionStatus;
  averageConfidence: number | null;
  model: string | null;
  correctionReason: string | null;
  createdByUserId: string;
  createdAtUtc: string;
  lastEditedByUserId: string | null;
  updatedAtUtc: string | null;
  validatedByUserId: string | null;
  validatedAtUtc: string | null;
  metadata?: PatientExamRevisionMetadata | null;
  structuredResults: PatientExamStructuredResult[];
  narrativeSections: PatientExamNarrativeSection[];
  structuredFindings: PatientExamStructuredFinding[];
  extractionIssues: PatientExamExtractionIssue[];
  referenceContext?: ExamReferenceContext | null;
}

export interface PatientExamDetail {
  id: string;
  patientId: string;
  doctorUserId: string;
  name: string;
  category: ExamCategory;
  status: ExamStatus;
  version: number;
  error: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
  processedAtUtc: string | null;
  cancelledByUserId: string | null;
  cancelledAtUtc: string | null;
  document: PatientExamDocument | null;
  activeRevision: PatientExamRevision | null;
  draftRevision: PatientExamRevision | null;
  attemptsRemaining: number;
  capabilities: PatientExamDetailCapabilities;
  /** Só em "Sem análise". */
  analysisHold: ExamAnalysisHold | null;
}

export interface DiscardFailedExamRequest {
  expectedVersion: number;
}

export interface OpenExamRevisionRequest {
  correctionReason: string;
  expectedVersion: number;
}

export interface ApplyExamReferenceContextRequest {
  expectedVersion: number;
}

export interface ClassifyExamRequest {
  category: Exclude<ExamCategory, "Não classificado">;
  expectedVersion: number;
}

export interface SaveExamRevisionRequest {
  revisionId: string;
  expectedVersion: number;
  structuredResults: PatientExamStructuredResult[];
  narrativeSections: PatientExamNarrativeSection[];
  structuredFindings: PatientExamStructuredFinding[];
  correctionReason: string | null;
  metadata: PatientExamRevisionMetadata | null;
}

export interface ClinicalExamHistoryPoint {
  date: string;
  numericValue: number | null;
  valueText: string;
  outOfRange: boolean;
}

export interface ClinicalExamResult extends ExamReferenceFields {
  id: string;
  catalogCode: string | null;
  name: string;
  subtitle: string | null;
  numericValue: number | null;
  valueText: string;
  unit: string | null;
  referenceText: string | null;
  detailedReferenceText: string | null;
  referenceState: ClinicalReferenceState;
  confidence: number | null;
  deltaPercent: number | null;
  history: ClinicalExamHistoryPoint[];
}

export interface ClinicalExamFinding {
  resultId: string;
  name: string;
  valueText: string;
  unit: string | null;
  referenceText: string | null;
  referenceState: ClinicalReferenceState;
  deltaPercent: number | null;
  /** Material da amostra do resultado; ausente numa API anterior a esse campo. */
  subtitle?: string | null;
}

export interface ClinicalExamStructuredFinding {
  id: string;
  key: string;
  value: string;
  confidence: number | null;
}

export interface ClinicalExamMetadata {
  collectedAtLocal: string | null;
  issuedOn: string | null;
  validatedAtUtc: string | null;
  requesterName: string | null;
  requesterRegistration: string | null;
  validatorName: string | null;
}

export interface ClinicalExamDocument {
  fileName: string;
  sizeBytes: number;
  source: string;
  pageCount: number | null;
}

export interface ClinicalExamNote {
  id: string;
  title: string;
  text: string;
  confidence: number | null;
}

export interface ClinicalExamCapabilities {
  canOpenDocument: boolean;
  canViewHistory: boolean;
  canOpenCorrection: boolean;
}

export interface ClinicalExamReport {
  id: string;
  patientId: string;
  name: string;
  category: string;
  version: number;
  metadata: ClinicalExamMetadata | null;
  document: ClinicalExamDocument | null;
  findings: ClinicalExamFinding[];
  structuredFindings: ClinicalExamStructuredFinding[];
  results: ClinicalExamResult[];
  notes: ClinicalExamNote[];
  capabilities: ClinicalExamCapabilities;
  referenceContext?: ExamReferenceContext | null;
}

export interface ClinicalExamTrend {
  catalogCode: string | null;
  name: string;
  unit: string | null;
  referenceState: ClinicalReferenceState;
  points: ClinicalExamHistoryPoint[];
  /** Material da amostra: separa a série de um analito medido em sangue e em urina. */
  subtitle?: string | null;
}

/** Um resultado dentro de uma série do comparativo, com o exame de onde veio. */
export interface ExamComparisonPoint {
  examId: string;
  /** Data da coleta (ISO, só a data). */
  date: string;
  numericValue: number | null;
  valueText: string;
  referenceState: ClinicalReferenceState;
  /** Variação sobre o ponto anterior da série; nula sem dois valores numéricos seguidos. */
  deltaPercent: number | null;
}

/**
 * Um analito acompanhado entre coletas (mesmo analito, unidade e material). Nome, unidade e
 * referência são os do resultado mais recente; os pontos vêm do mais antigo para o mais novo.
 */
export interface ExamComparisonSeries extends ExamReferenceFields {
  key: string;
  catalogCode: string | null;
  name: string;
  subtitle: string | null;
  unit: string | null;
  referenceText: string | null;
  points: ExamComparisonPoint[];
}

export interface PatientExamComparison {
  series: ExamComparisonSeries[];
}

export interface PatientClinicalSummary {
  latestReport: ClinicalExamReport | null;
  totalFindingCount: number;
  structuredFindings: ClinicalExamStructuredFinding[];
  findings: ClinicalExamFinding[];
  trends: ClinicalExamTrend[];
  latestCollectionDate: string | null;
  capabilities: PatientExamCapabilities;
}

export interface ValidateExamRevisionRequest {
  revisionId: string;
  expectedVersion: number;
}

export interface DoctorScheduleInterval {
  id: string;
  dayOfWeek: ScheduleDay;
  startLocal: string;
  endLocal: string;
}

/**
 * Ausência do médico numa data. Sem horário (`null`), vale o dia inteiro; com horário, bloqueia
 * só [startLocal, endLocal), em hora local da clínica ("HH:mm:ss"). Os campos são opcionais
 * porque API e web implantam separadamente: uma API anterior não os envia.
 */
export interface DoctorScheduleBlock {
  id: string;
  date: string;
  startLocal?: string | null;
  endLocal?: string | null;
  reason: string | null;
}

export interface CreateDoctorScheduleBlockRequest {
  date: string;
  reason: string | null;
  /** "HH:mm"; omitidos, bloqueiam o dia inteiro. */
  startLocal?: string;
  endLocal?: string;
}

/** Vários dias seguidos de uma vez: cada data de `fromDate` a `untilDate` vira um dia inteiro. */
export interface CreateDoctorScheduleBlockRangeRequest {
  fromDate: string;
  untilDate: string;
  reason: string | null;
}

export interface DoctorScheduleBlockRange {
  blocks: DoctorScheduleBlock[];
  /** Datas do período que já tinham bloqueio e ficaram como estavam. */
  skippedDates: string[];
}

export interface DoctorSchedule {
  doctorUserId: string;
  slotDurationMinutes: number;
  intervals: DoctorScheduleInterval[];
  blocks: DoctorScheduleBlock[];
}

export interface UpdateDoctorScheduleRequest {
  defaultAppointmentDurationMinutes: number;
  intervals: Array<{
    dayOfWeek: ScheduleDay;
    startLocal: string;
    endLocal: string;
  }>;
}

export interface AvailabilitySlot {
  startUtc: string;
  endUtc: string;
  label: string;
}

/** Trecho bloqueado de um dia com agenda, em hora local da clínica ("HH:mm:ss"), sem o motivo. */
export interface AvailabilityBlockedPeriod {
  startLocal: string;
  endLocal: string;
}

export interface AvailabilityDay {
  date: string;
  status: AvailabilityDayStatus;
  slots: AvailabilitySlot[];
  /** Opcional pelo mesmo motivo de `DoctorScheduleBlock.startLocal`. */
  blockedPeriods?: AvailabilityBlockedPeriod[];
}

export interface DoctorAvailability {
  doctorUserId: string;
  timeZoneId: string;
  slotDurationMinutes: number;
  days: AvailabilityDay[];
}

export interface WhatsAppConfig {
  phoneNumberId: string;
  templateName: string;
  enabled: boolean;
  hasToken: boolean;
  updatedAtUtc: string | null;
}

/** Totais de um período dos Indicadores. A consulta entra pela data agendada, no fuso da clínica. */
export interface IndicatorTotals {
  /** Pacientes distintos com consulta realizada. */
  patientsAttended: number;
  /** Pacientes cuja primeira consulta realizada (no alcance pedido) cai no período. */
  newPatients: number;
  completed: number;
  noShows: number;
  cancelled: number;
  /** Realizadas presenciais e por teleconsulta. */
  inPerson: number;
  teleconsultation: number;
  /** Realizadas sem convênio (particular) e com convênio. */
  privateCompleted: number;
  planCompleted: number;
  privateRevenue: number;
  planRevenue: number;
  /** Realizadas sem valor registrado: ficam fora do faturamento. */
  unpricedCompleted: number;
  averageDurationMinutes: number | null;
  averageWaitMinutes: number | null;
}

export interface IndicatorMonth {
  /** "2026-01". */
  month: string;
  patientsAttended: number;
  completed: number;
  privateRevenue: number;
  planRevenue: number;
}

export interface IndicatorOrigin {
  /** Nulo = particular. */
  healthcarePlanId: string | null;
  completed: number;
  revenue: number;
}

export interface IndicatorDoctor {
  doctorUserId: string;
  patientsAttended: number;
  completed: number;
  revenue: number;
}

export interface IndicatorsResponse {
  /** Dias locais da clínica (YYYY-MM-DD), inclusivos. */
  from: string;
  to: string;
  /** Nulo = clínica inteira. */
  doctorUserId: string | null;
  current: IndicatorTotals;
  /** Só vem quando o pedido leva o período de comparação. */
  previous: IndicatorTotals | null;
  /** Os 12 meses do ano de `to`. */
  months: IndicatorMonth[];
  /** Só origens com consulta realizada no período. */
  origins: IndicatorOrigin[];
  /** Só no alcance da clínica inteira; senão vem vazio. */
  doctors: IndicatorDoctor[];
}

export interface ConsultationFeePlan {
  healthcarePlanId: string;
  amount: number;
}

/** Tabela de valores de um médico: é copiada para a consulta quando ela é concluída. */
export interface ConsultationFees {
  doctorUserId: string;
  privateAmount: number | null;
  plans: ConsultationFeePlan[];
  /** Consultas realizadas desse médico ainda sem valor. */
  unpricedCompleted: number;
}

export interface ConsultationFeesRequest {
  privateAmount: number | null;
  /** Substitui a tabela inteira. */
  plans: ConsultationFeePlan[];
}

export interface ConsultationFeesApplyResult {
  applied: number;
  unpricedCompleted: number;
}
