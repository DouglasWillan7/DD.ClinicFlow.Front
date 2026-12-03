import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { useEffect, type ChangeEvent } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import {
  documentCountries,
  documentPlaceholder,
  documentTypesFor,
  formatDocumentInput,
} from "../../auth/documentIdentity";
import { Button } from "../../components/Button";
import { InlineError } from "../../components/Feedback";
import { Field, SelectField, TextAreaField } from "../../components/Field";
import { bloodTypeOptions } from "./patientFormatters";
import { patientSchema, type PatientFormValue } from "./patientForm";
import { PatientPhoneField } from "./PatientPhoneField";
import styles from "./PatientsPage.module.css";

interface PatientFormProps {
  initialValue: PatientFormValue;
  submitLabel: string;
  onSubmit: (value: PatientFormValue) => void;
  onCancel: () => void;
  pending: boolean;
  serverError: string | null;
}

export function PatientForm({
  initialValue,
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
    formState: { errors },
  } = useForm<PatientFormValue>({
    resolver: zodResolver(patientSchema),
    defaultValues: initialValue,
  });
  const documentCountryCode = useWatch({ control, name: "documentCountryCode" });
  const documentType = useWatch({ control, name: "documentType" });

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

  return (
    <form
      className={styles.form}
      onSubmit={handleSubmit((value) => onSubmit(value))}
      noValidate
    >
      <Field
        className={styles.wide}
        label="Nome completo"
        autoComplete="name"
        error={errors.name?.message}
        {...register("name")}
      />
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
        inputMode={documentCountryCode === "BR" && documentType === "CPF" ? "numeric" : "text"}
        autoComplete="off"
        placeholder={documentPlaceholder(documentCountryCode, documentType)}
        maxLength={80}
        error={errors.document?.message}
        {...register("document", { onChange: maskDocument })}
      />
      <Field
        label="E-mail"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register("email")}
      />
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
        hint="Usado somente para selecionar faixas laboratoriais impressas no laudo."
        error={errors.sexForClinicalUse?.message}
        {...register("sexForClinicalUse", { setValueAs: (value) => value || null })}
      >
        <option value="">Não informado</option>
        <option value="Feminino">Feminino</option>
        <option value="Masculino">Masculino</option>
      </SelectField>
      <Field
        label="Data de nascimento"
        type="date"
        max={format(new Date(), "yyyy-MM-dd")}
        error={errors.birthDate?.message}
        {...register("birthDate")}
      />
      <TextAreaField
        className={styles.wide}
        label="Observações"
        placeholder="Informações operacionais relevantes para o atendimento"
        error={errors.notes?.message}
        {...register("notes")}
      />
      {serverError ? (
        <div className={styles.wide}>
          <InlineError>{serverError}</InlineError>
        </div>
      ) : null}
      <div className={styles.actions}>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
