import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { HeartPulse, Phone, UserRound } from "lucide-react";
import { useEffect, type ChangeEvent, type ReactNode } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useConfirmDiscard, useUnsavedChangesGuard } from "../../app/unsavedChanges";
import {
  documentCountries,
  documentPlaceholder,
  documentTypesFor,
  formatDocumentInput,
} from "../../auth/documentIdentity";
import { Button } from "../../components/Button";
import { InlineError } from "../../components/Feedback";
import { Field, SelectField, TextAreaField } from "../../components/Field";
import { FormActions, FormSection } from "../../components/FormSection";
import formStyles from "../../components/FormSection.module.css";
import { bloodTypeOptions, formatPatientDocument } from "./patientFormatters";
import { patientSchema, type PatientFormValue } from "./patientForm";
import { PatientPhoneField } from "./PatientPhoneField";
import registrationStyles from "./PatientRegistrationForm.module.css";
import styles from "./PatientsPage.module.css";

interface PatientFormProps {
  initialValue: PatientFormValue;
  /** Complemento da explicação da seção "Dados para o atendimento", no cadastro. */
  careInfo?: string;
  /**
   * Coluna da foto, à esquerda dos campos da Identificação. No cadastro a foto ainda não tem
   * paciente, então recebe o nome que está sendo digitado.
   */
  photo?: ReactNode | ((name: string) => ReactNode);
  /** Linha acima dos campos da Identificação, como o número do prontuário. */
  identityNote?: ReactNode;
  /**
   * O documento já foi consultado antes do cadastro e não pode mudar aqui: outro documento
   * precisa de outra consulta, que pode encontrar um cadastro existente.
   */
  documentLocked?: boolean;
  onChangeDocument?: () => void;
  /** Chamado a cada alteração, para descartar o erro do envio anterior. */
  onChange?: () => void;
  loadingLabel?: string;
  submitLabel: string;
  onSubmit: (value: PatientFormValue) => void;
  onCancel: () => void;
  pending: boolean;
  serverError: string | null;
}

/**
 * Formulário do cadastro do paciente, no mesmo padrão do vínculo em Equipe e de Meu perfil:
 * um cartão por assunto e as ações presas ao pé da tela.
 */
export function PatientForm({
  initialValue,
  careInfo,
  photo,
  identityNote,
  documentLocked = false,
  onChangeDocument,
  onChange,
  loadingLabel,
  submitLabel,
  onSubmit,
  onCancel,
  pending,
  serverError,
}: PatientFormProps) {
  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isDirty },
  } = useForm<PatientFormValue>({
    resolver: zodResolver(patientSchema),
    defaultValues: initialValue,
  });
  // Cancelar e os links da tela só descartam o que foi digitado após confirmação.
  useUnsavedChangesGuard(isDirty);
  const confirmDiscard = useConfirmDiscard();
  const documentCountryCode = useWatch({ control, name: "documentCountryCode" });
  const documentType = useWatch({ control, name: "documentType" });
  const name = useWatch({ control, name: "name" });

  // O tipo anterior pode não existir no país novo (ex.: CPF fora do Brasil). Sem esta troca a
  // lista mostrava o primeiro tipo do país, mas o formulário seguia enviando o tipo antigo.
  // Ela acontece depois do render, quando o <select> já tem as opções do país escolhido.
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

  // Os campos da Identificação são os mesmos com ou sem a coluna da foto ao lado.
  const identityFields = (
    <div className={formStyles.grid}>
      <Field
        className={formStyles.wide}
        label="Nome completo"
        autoComplete="name"
        error={errors.name?.message}
        {...register("name")}
      />
      {documentLocked ? (
        <div className={`${registrationStyles.lockedDocument} ${formStyles.wide}`}>
          <dl>
            <dt>Documento</dt>
            <dd>
              {documentTypesFor(documentCountryCode).find(
                (type) => type.code === documentType,
              )?.label ?? documentType}{" "}
              {formatPatientDocument(
                documentCountryCode,
                documentType,
                initialValue.document,
              )}
            </dd>
          </dl>
          {onChangeDocument ? (
            <Button type="button" variant="ghost" onClick={onChangeDocument}>
              Alterar documento
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <SelectField label="País do documento" {...register("documentCountryCode")}>
            {documentCountries.map((country) => (
              <option key={country.code} value={country.code}>{country.label}</option>
            ))}
          </SelectField>
          <SelectField label="Tipo de documento" {...register("documentType")}>
            {documentTypesFor(documentCountryCode).map((type) => (
              <option key={type.code} value={type.code}>{type.label}</option>
            ))}
          </SelectField>
          <Field
            label="Documento"
            inputMode={
              documentCountryCode === "BR" && documentType === "CPF" ? "numeric" : "text"
            }
            autoComplete="off"
            placeholder={documentPlaceholder(documentCountryCode, documentType)}
            maxLength={80}
            error={errors.document?.message}
            {...register("document", { onChange: maskDocument })}
          />
        </>
      )}
      <Field
        label="Data de nascimento"
        type="date"
        max={format(new Date(), "yyyy-MM-dd")}
        error={errors.birthDate?.message}
        {...register("birthDate")}
      />
    </div>
  );

  return (
    <form
      className={styles.sectionedForm}
      onSubmit={handleSubmit((value) => onSubmit(value))}
      onChangeCapture={onChange}
      aria-busy={pending}
      noValidate
    >
      <FormSection
        id="patient-identity"
        marker={<UserRound />}
        title="Identificação"
        info="Nome e documento que identificam o paciente."
      >
        {photo ? (
          <div className={formStyles.withPhoto}>
            {typeof photo === "function" ? photo(name) : photo}
            <div className={formStyles.besidePhoto}>
              {identityNote}
              {identityFields}
            </div>
          </div>
        ) : (
          <>
            {identityNote}
            {identityFields}
          </>
        )}
      </FormSection>

      <FormSection
        id="patient-contact"
        marker={<Phone />}
        title="Contato"
        info="Por onde a clínica fala com o paciente."
      >
        <div className={formStyles.grid}>
          <Controller
            name="phone"
            control={control}
            render={({ field }) => (
              <PatientPhoneField
                ref={field.ref}
                name={field.name}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={errors.phone?.message}
              />
            )}
          />
          <Field
            label="E-mail"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register("email")}
          />
        </div>
      </FormSection>

      <FormSection
        id="patient-care"
        marker={<HeartPulse />}
        title="Dados para o atendimento"
        info={`Informações de apoio ao atendimento e aos laudos.${careInfo ? ` ${careInfo}` : ""}`}
      >
        <div className={formStyles.grid}>
          <SelectField
            label="Tipo sanguíneo"
            error={errors.bloodType?.message}
            {...register("bloodType", { setValueAs: (value) => value || null })}
          >
            <option value="">Não informado</option>
            {bloodTypeOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Sexo para referência laboratorial"
            hintAs="tooltip"
            hint="Usado somente para selecionar faixas laboratoriais impressas no laudo."
            error={errors.sexForClinicalUse?.message}
            {...register("sexForClinicalUse", { setValueAs: (value) => value || null })}
          >
            <option value="">Não informado</option>
            <option value="Feminino">Feminino</option>
            <option value="Masculino">Masculino</option>
          </SelectField>
          <TextAreaField
            className={formStyles.wide}
            label="Observações"
            placeholder="Informações operacionais relevantes para o atendimento"
            error={errors.notes?.message}
            {...register("notes")}
          />
        </div>
      </FormSection>

      {serverError ? <InlineError>{serverError}</InlineError> : null}

      <FormActions>
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() => confirmDiscard(onCancel)}
        >
          Cancelar
        </Button>
        <Button type="submit" loading={pending} loadingLabel={loadingLabel}>
          {submitLabel}
        </Button>
      </FormActions>
    </form>
  );
}
