import { useId, useState, type FormEvent } from "react";
import type { AssessmentParameter, BodyAssessment } from "../../api/types";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Field } from "../../components/Field";
import {
  emptyDraft,
  parseAssessmentDraft,
  todayIso,
  type AssessmentDraft,
  type DraftErrors,
  type MeasurementPayload,
} from "./assessmentForm";
import { measurementValue } from "./bodyAssessments";
import { formatMetricValue } from "./assessmentMetrics";
import { isFormOnly, parameterLabel } from "./assessmentParameters";
import { formatDateOnly } from "./patientFormatters";
import styles from "./PatientAssessmentsPage.module.css";

export interface NewAssessmentDialogProps {
  open: boolean;
  patientName: string;
  /** Campos do formulário: os parâmetros em uso do médico, fora o IMC, na ordem da lista. */
  parameters: AssessmentParameter[];
  /** Última avaliação: alimenta a referência mostrada em cada campo. */
  previous: BodyAssessment | null;
  previousHeightCm: number | null;
  pending: boolean;
  serverError: string | null;
  onClose(): void;
  onSubmit(payload: { assessedOn: string; measurements: MeasurementPayload[] }): void;
}

const noErrors: DraftErrors = { fields: {} };

/**
 * O formulário só existe enquanto o diálogo está aberto: cada abertura começa
 * com a data de hoje e os campos vazios, sem efeito para limpar o estado.
 */
export function NewAssessmentDialog(props: NewAssessmentDialogProps) {
  return props.open ? <NewAssessmentForm {...props} /> : null;
}

function NewAssessmentForm({
  patientName,
  parameters,
  previous,
  previousHeightCm,
  pending,
  serverError,
  onClose,
  onSubmit,
}: NewAssessmentDialogProps) {
  const formId = useId();
  const [assessedOn, setAssessedOn] = useState(todayIso);
  const [draft, setDraft] = useState<AssessmentDraft>(emptyDraft);
  const [errors, setErrors] = useState<DraftErrors>(noErrors);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const result = parseAssessmentDraft(assessedOn, draft, parameters);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors(noErrors);
    onSubmit({ assessedOn, measurements: result.measurements });
  }

  function referenceFor(parameter: AssessmentParameter) {
    const value =
      measurementValue(previous, parameter.id) ??
      (isFormOnly(parameter) ? previousHeightCm : null);
    if (value === null) return null;
    const text = formatMetricValue(value, parameter.decimals);
    return parameter.unit ? `${text} ${parameter.unit}` : text;
  }

  return (
    <Dialog
      size="lg"
      title="Nova avaliação"
      description={`Paciente: ${patientName}${
        previous
          ? ` · última avaliação em ${formatDateOnly(previous.assessedOn)}`
          : " · primeira avaliação"
      }. Campos em branco não são registrados nesta data.`}
      closeLabel="Fechar nova avaliação"
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            Salvar avaliação
          </Button>
        </>
      }
    >
      <form id={formId} className={styles.dialogForm} onSubmit={handleSubmit} noValidate>
        <Field
          className={styles.dialogDate}
          label="Data da avaliação"
          name="assessedOn"
          type="date"
          autoFocus
          value={assessedOn}
          max={todayIso()}
          error={errors.assessedOn}
          onChange={(event) => setAssessedOn(event.target.value)}
        />

        <div className={styles.dialogGrid}>
          {parameters.map((parameter) => {
            // O id do parâmetro é um UUID: o prefixo evita um id de elemento começando por dígito.
            const fieldId = `medida-${parameter.id}`;
            const error = errors.fields[parameter.id];
            const reference = referenceFor(parameter);
            const describedBy = error
              ? `${fieldId}-error`
              : reference
                ? `${fieldId}-hint`
                : undefined;

            return (
              <div key={parameter.id} className={styles.measureField}>
                <label htmlFor={fieldId}>{parameterLabel(parameter)}</label>
                <div className={styles.measureInput}>
                  <input
                    id={fieldId}
                    name={fieldId}
                    type="text"
                    inputMode={parameter.decimals === 0 ? "numeric" : "decimal"}
                    autoComplete="off"
                    value={draft[parameter.id] ?? ""}
                    aria-invalid={Boolean(error)}
                    aria-describedby={describedBy}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        [parameter.id]: event.target.value,
                      }))
                    }
                  />
                  {parameter.unit ? <span aria-hidden="true">{parameter.unit}</span> : null}
                </div>
                {error ? (
                  <small id={`${fieldId}-error`} className={styles.fieldError}>
                    {error}
                  </small>
                ) : reference ? (
                  <small id={`${fieldId}-hint`}>Anterior: {reference}</small>
                ) : null}
              </div>
            );
          })}
        </div>

        {errors.summary || serverError ? (
          <p className={styles.formError} role="alert">
            {errors.summary ?? serverError}
          </p>
        ) : null}

      </form>
    </Dialog>
  );
}
