import { CircleOff, UserRoundCheck } from "lucide-react";
import type { ExistingPatientPreview } from "../../api/types";
import { Button } from "../../components/Button";
import { InlineError } from "../../components/Feedback";
import { FormActions, FormSection } from "../../components/FormSection";
import { StatusBadge } from "../../components/StatusBadge";
import { formatBloodType, formatDateOnly } from "./patientFormatters";
import styles from "./PatientRegistrationForm.module.css";
import pageStyles from "./PatientsPage.module.css";

interface ExistingPatientConfirmationProps {
  patient: ExistingPatientPreview;
  /** Documento já formatado para exibição (ex.: "CPF 529.982.247-25"). */
  documentLabel: string;
  onConfirm: () => void;
  onBack: () => void;
  onCancel: () => void;
  pending: boolean;
  serverError: string | null;
}

const notInformed = "Não informado";

/**
 * A pessoa já existe no cadastro global. A recepção só confere os dados: confirmar
 * cria o vínculo com a clínica, sem cadastrar outro paciente. É somente leitura
 * porque o cadastro é compartilhado: corrigir aqui mudaria o dado para as outras
 * clínicas sem que a recepção percebesse; a correção fica para a tela de edição.
 */
export function ExistingPatientConfirmation({
  patient,
  documentLabel,
  onConfirm,
  onBack,
  onCancel,
  pending,
  serverError,
}: ExistingPatientConfirmationProps) {
  return (
    <div className={pageStyles.sectionedForm} aria-busy={pending}>
      <FormSection
        id="existing-patient"
        marker={<UserRoundCheck />}
        title="Confirme os dados do paciente"
        description="Este documento já tem cadastro no ClinicFlow. Confira os dados com a pessoa: ao confirmar, ela passa a ser paciente desta clínica e nenhum cadastro novo é criado."
      >
        <div className={styles.badges}>
          <StatusBadge tone="info" icon={UserRoundCheck}>Cadastro existente</StatusBadge>
          {patient.isActive ? null : (
            <StatusBadge tone="neutral" icon={CircleOff}>Inativo</StatusBadge>
          )}
        </div>

          <dl className={styles.summary}>
            <div>
              <dt>Nome completo</dt>
              <dd>{patient.name}</dd>
            </div>
            <div>
              <dt>Documento</dt>
              <dd>{documentLabel}</dd>
            </div>
            <div>
              <dt>WhatsApp</dt>
              <dd>{patient.phone}</dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd>{patient.email ?? notInformed}</dd>
            </div>
            <div>
              <dt>Data de nascimento</dt>
              <dd>{patient.birthDate ? formatDateOnly(patient.birthDate) : notInformed}</dd>
            </div>
            <div>
              <dt>Tipo sanguíneo</dt>
              <dd>{patient.bloodType ? formatBloodType(patient.bloodType) : notInformed}</dd>
            </div>
            <div>
              <dt>Sexo para referência laboratorial</dt>
              <dd>{patient.sexForClinicalUse ?? notInformed}</dd>
            </div>
            <div className={styles.summaryWide}>
              <dt>Observações</dt>
              <dd>{patient.notes?.trim() || "Sem observações"}</dd>
            </div>
          </dl>

          {patient.isActive ? null : (
            <p className={styles.note}>
              Este cadastro está inativo. Ao confirmar, ele volta a ficar ativo.
            </p>
          )}
          <p className={styles.note}>
            Ao vincular, os médicos desta clínica passam a registrar e ver os atendimentos feitos
            aqui. O que foi registrado em outras clínicas não aparece.
          </p>
      </FormSection>

      {serverError ? <InlineError>{serverError}</InlineError> : null}

      <FormActions>
        <Button type="button" variant="ghost" disabled={pending} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={onBack}>
          Voltar
        </Button>
        <Button
          type="button"
          loading={pending}
          loadingLabel="Vinculando paciente…"
          onClick={onConfirm}
        >
          Confirmar e vincular
        </Button>
      </FormActions>
    </div>
  );
}
