import { zodResolver } from "@hookform/resolvers/zod";
import { IdCard } from "lucide-react";
import { useEffect, type ChangeEvent, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  documentCountries,
  documentPlaceholder,
  documentTypesFor,
  formatDocumentInput,
} from "../../auth/documentIdentity";
import { Button } from "../../components/Button";
import { InlineError } from "../../components/Feedback";
import { Field, SelectField } from "../../components/Field";
import { FormActions, FormSection } from "../../components/FormSection";
import formStyles from "../../components/FormSection.module.css";
import { patientDocumentSchema, type PatientDocumentValue } from "./patientForm";
import styles from "./PatientsPage.module.css";

interface PatientDocumentStepProps {
  initialValue: PatientDocumentValue;
  onSubmit: (value: PatientDocumentValue) => void;
  onCancel: () => void;
  /** Chamado quando o documento muda, para descartar o resultado da consulta anterior. */
  onChange?: () => void;
  pending: boolean;
  serverError: string | null;
  /** Resultado da consulta que mantém a pessoa nesta etapa (ex.: já é paciente da clínica). */
  notice?: ReactNode;
}

/**
 * O cadastro começa pelo documento: é ele que diz se a pessoa já existe no
 * ClinicFlow, antes de a recepção digitar qualquer outro dado.
 */
export function PatientDocumentStep({
  initialValue,
  onSubmit,
  onCancel,
  onChange,
  pending,
  serverError,
  notice,
}: PatientDocumentStepProps) {
  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<PatientDocumentValue>({
    resolver: zodResolver(patientDocumentSchema),
    defaultValues: initialValue,
    mode: "onTouched",
  });
  const documentCountryCode = useWatch({ control, name: "documentCountryCode" });
  const documentType = useWatch({ control, name: "documentType" });

  // O tipo anterior pode não existir no país novo (ex.: CPF fora do Brasil). A troca
  // acontece depois do render, quando o <select> já tem as opções do país escolhido.
  useEffect(() => {
    const types = documentTypesFor(documentCountryCode);
    if (!types.some((type) => type.code === documentType)) {
      setValue("documentType", types[0].code);
    }
  }, [documentCountryCode, documentType, setValue]);

  // Trocar o país ou o tipo refaz a máscara sobre o que já foi digitado (voltar para CPF com
  // um passaporte no campo, por exemplo).
  useEffect(() => {
    const current = getValues("document");
    const formatted = formatDocumentInput(documentCountryCode, documentType, current);
    if (formatted !== current) setValue("document", formatted);
  }, [documentCountryCode, documentType, getValues, setValue]);

  // A máscara entra pelo setValue: o campo é do react-hook-form, que já leu o valor digitado
  // quando este onChange roda.
  const maskDocument = (event: ChangeEvent<HTMLInputElement>) => {
    setValue(
      "document",
      formatDocumentInput(
        getValues("documentCountryCode"),
        getValues("documentType"),
        event.target.value,
      ),
    );
  };

  return (
    <form
      className={styles.sectionedForm}
      onSubmit={(event) => void handleSubmit((value) => onSubmit(value))(event)}
      onChangeCapture={() => onChange?.()}
      aria-busy={pending}
      noValidate
    >
      <FormSection
        id="patient-document"
        marker={<IdCard />}
        title="Consulta do documento"
        description="O documento mostra se a pessoa já tem cadastro no ClinicFlow. Se tiver, você só confirma os dados e ela passa a ser paciente desta clínica."
      >
        <div className={formStyles.grid}>
          <SelectField label="País do documento" {...register("documentCountryCode")}>
            {documentCountries.map((item) => (
              <option key={item.code} value={item.code}>{item.label}</option>
            ))}
          </SelectField>
          <SelectField label="Tipo de documento" {...register("documentType")}>
            {documentTypesFor(documentCountryCode).map((type) => (
              <option key={type.code} value={type.code}>{type.label}</option>
            ))}
          </SelectField>
          <Field
            className={formStyles.wide}
            label="Documento"
            inputMode={documentCountryCode === "BR" && documentType === "CPF" ? "numeric" : "text"}
            autoComplete="off"
            placeholder={documentPlaceholder(documentCountryCode, documentType)}
            maxLength={80}
            error={errors.document?.message}
            {...register("document", { onChange: maskDocument })}
          />
        </div>

        {notice}
      </FormSection>

      {serverError ? <InlineError>{serverError}</InlineError> : null}

      <FormActions>
        <Button type="button" variant="secondary" disabled={pending} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={pending} loadingLabel="Consultando documento…">
          Continuar
        </Button>
      </FormActions>
    </form>
  );
}
