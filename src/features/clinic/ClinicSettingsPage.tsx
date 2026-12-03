import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isPossiblePhoneNumber } from "libphonenumber-js";
import { useEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "../../api/client";
import type { Clinic, ClinicPlan } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import {
  emptyAddress,
  fromAddressDetails,
  isAddressBlank,
  toAddressDetails,
  validateAddress,
  type AddressErrors,
  type AddressValues,
} from "../../components/address";
import { AddressFields } from "../../components/AddressFields";
import { Button } from "../../components/Button";
import {
  ErrorBlock,
  InlineError,
  LoadingBlock,
  SuccessNote,
} from "../../components/Feedback";
import { Field, SelectField } from "../../components/Field";
import { InternationalPhoneField } from "../../components/InternationalPhoneField";
import { onboardingKey } from "../onboarding/onboarding";
import { ClinicSettingsHeader } from "./ClinicSettingsHeader";
import { clinicTimeZones } from "./clinicTimeZone";
import styles from "./SettingsLayout.module.css";

const clinicSchema = z
  .object({
    name: z.string().trim().min(2, "Informe o nome da clínica."),
    phone: z
      .string()
      .trim()
      .refine(
        (value) => isPossiblePhoneNumber(value),
        "Informe um telefone válido para o país selecionado.",
      ),
    addressCountryCode: z.string().length(2),
    address: z.object({
      postalCode: z.string(),
      street: z.string(),
      number: z.string(),
      complement: z.string(),
      neighborhood: z.string(),
      city: z.string(),
      state: z.string(),
    }),
    // Texto livre de antes do endereço em campos. Não é editado: só decide se os campos
    // podem ficar vazios, para a clínica antiga salvar o resto sem redigitar o endereço.
    legacyAddress: z.string(),
    timeZoneId: z.string().min(1),
  })
  .superRefine((value, context) => {
    if (isAddressBlank(value.address)) {
      if (!value.legacyAddress.trim()) {
        context.addIssue({
          code: "custom",
          path: ["address", "postalCode"],
          message: "Informe o endereço da clínica.",
        });
      }
      return;
    }
    const errors = validateAddress(value.addressCountryCode, value.address);
    for (const [field, message] of Object.entries(errors)) {
      context.addIssue({ code: "custom", path: ["address", field], message });
    }
  });

type ClinicForm = z.infer<typeof clinicSchema>;

function clinicFormValues(clinic: Clinic): ClinicForm {
  const details = clinic.addressDetails ?? null;
  return {
    name: clinic.name,
    phone: clinic.phone ?? "",
    addressCountryCode: details?.countryCode ?? "BR",
    address: fromAddressDetails(details),
    legacyAddress: details ? "" : (clinic.address ?? ""),
    timeZoneId: clinic.timeZoneId,
  };
}

function addressErrorMessages(
  errors: Partial<Record<keyof AddressValues, { message?: string }>> | undefined,
): AddressErrors {
  const messages: AddressErrors = {};
  for (const [field, error] of Object.entries(errors ?? {})) {
    if (error?.message) messages[field as keyof AddressValues] = error.message;
  }
  return messages;
}
const clinicKey = ["clinic", "current"] as const;

export function ClinicSettingsPage() {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const query = useQuery({
    queryKey: clinicKey,
    queryFn: () => request<Clinic>("/clinics/current"),
  });
  const {
    register,
    control,
    reset,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm<ClinicForm>({
    resolver: zodResolver(clinicSchema),
    defaultValues: {
      name: "",
      phone: "",
      addressCountryCode: "BR",
      address: emptyAddress,
      legacyAddress: "",
      timeZoneId: "America/Sao_Paulo",
    },
  });
  const addressCountryCode = useWatch({ control, name: "addressCountryCode" });
  const legacyAddress = useWatch({ control, name: "legacyAddress" });

  useEffect(() => {
    if (query.data) reset(clinicFormValues(query.data));
  }, [query.data, reset]);

  const mutation = useMutation({
    mutationFn: (values: ClinicForm) =>
      request<Clinic>("/clinics/current", {
        method: "PUT",
        body: JSON.stringify({
          name: values.name,
          phone: values.phone,
          timeZoneId: values.timeZoneId,
          // A linha atual vai junto sem alteração: a API a ignora quando recebe os campos, e
          // é ela que mantém o texto livre da clínica antiga que salvou sem preenchê-los.
          address: query.data?.address ?? null,
          addressDetails: isAddressBlank(values.address)
            ? null
            : toAddressDetails(values.addressCountryCode, values.address),
        }),
      }),
    onSuccess: (clinic) => {
      queryClient.setQueryData(clinicKey, clinic);
      void queryClient.invalidateQueries({ queryKey: onboardingKey });
      setSaved(true);
    },
    onMutate: () => setSaved(false),
  });
  const planMutation = useMutation({
    mutationFn: (plan: ClinicPlan) =>
      request<Clinic>("/clinics/current/plan", {
        method: "PUT",
        body: JSON.stringify({ plan }),
      }),
    onSuccess: (clinic) => {
      queryClient.setQueryData(clinicKey, clinic);
      void queryClient.invalidateQueries({ queryKey: ["clinic", "team"] });
      void queryClient.invalidateQueries({ queryKey: onboardingKey });
    },
  });

  // Salva na hora, como a troca de plano: é uma opção isolada, sem relação com o formulário acima.
  const examAnalysisMutation = useMutation({
    mutationFn: (enabled: boolean) =>
      request<Clinic>("/clinics/current/exam-analysis", {
        method: "PUT",
        body: JSON.stringify({ enabled }),
      }),
    onSuccess: (clinic) => {
      queryClient.setQueryData(clinicKey, clinic);
      // A tela de exames pergunta à API se a análise pode começar; a resposta acabou de mudar.
      void queryClient.invalidateQueries({ queryKey: ["exams", "analysis-availability"] });
    },
  });
  // Resposta antiga em cache não traz o campo; a opção nasce ligada no backend.
  const examAnalysisEnabled = query.data?.aiExamAnalysisEnabled ?? true;

  const submit = handleSubmit((values) => mutation.mutate(values));

  return (
    <>
      <ClinicSettingsHeader />
      <div className={styles.content}>
        {query.isLoading ? (
          <LoadingBlock label="Carregando a clínica…" />
        ) : query.isError ? (
          <ErrorBlock
            message="Não foi possível carregar os dados da clínica."
            retry={() => void query.refetch()}
          />
        ) : (
          <div className={styles.sectionStack}>
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2>Perfil operacional</h2>
                  <p>Use os dados que a secretaria reconhece no dia a dia.</p>
                </div>
              </div>
              <form className={styles.form} onSubmit={submit} noValidate>
                <Field
                  className={styles.wide}
                  label="Nome da clínica"
                  placeholder="Ex.: Clínica Horizonte"
                  error={errors.name?.message}
                  {...register("name")}
                />
                <Controller
                  name="phone"
                  control={control}
                  render={({ field }) => (
                    <InternationalPhoneField
                      ref={field.ref}
                      name={field.name}
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      label="Telefone"
                      countrySelectLabel="País ou região do telefone"
                      hint="Selecione o país e digite o número com DDD."
                      error={errors.phone?.message}
                    />
                  )}
                />
                <SelectField
                  label="Fuso horário"
                  error={errors.timeZoneId?.message}
                  {...register("timeZoneId")}
                >
                  {clinicTimeZones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.label}
                    </option>
                  ))}
                </SelectField>
                <div className={styles.wide}>
                  <Controller
                    name="address"
                    control={control}
                    render={({ field }) => (
                      <AddressFields
                        legend="Endereço"
                        countryCode={addressCountryCode}
                        value={field.value}
                        onChange={field.onChange}
                        onCountryChange={(countryCode) =>
                          setValue("addressCountryCode", countryCode, { shouldDirty: true })
                        }
                        errors={addressErrorMessages(errors.address)}
                      />
                    )}
                  />
                  {legacyAddress ? (
                    <p className={styles.legacyAddress}>
                      Endereço atual: <strong>{legacyAddress}</strong>. Ele continua valendo
                      até você preencher os campos acima.
                    </p>
                  ) : null}
                </div>
                <div className={styles.actions}>
                  {saved ? <SuccessNote>Dados atualizados.</SuccessNote> : null}
                  {mutation.isError ? (
                    <InlineError>
                      {mutation.error instanceof ApiError
                        ? mutation.error.message
                        : "Não foi possível salvar."}
                    </InlineError>
                  ) : null}
                  <Button type="submit" loading={mutation.isPending}>
                    Salvar dados
                  </Button>
                </div>
              </form>
            </section>
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2>Plano e capacidade</h2>
                  <p>
                    O plano limita médicos, não as responsabilidades
                    administrativas.
                  </p>
                </div>
              </div>
              <div className={styles.planOptions}>
                <button
                  type="button"
                  className={
                    query.data?.plan === "Solo" ? styles.planActive : undefined
                  }
                  aria-pressed={query.data?.plan === "Solo"}
                  disabled={planMutation.isPending}
                  onClick={() => planMutation.mutate("Solo")}
                >
                  <strong>Individual</strong>
                  <span>Um médico fundador, com administração completa.</span>
                  <small>
                    {query.data?.plan === "Solo"
                      ? "Plano atual"
                      : "Mudar para Individual"}
                  </small>
                </button>
                <button
                  type="button"
                  className={
                    query.data?.plan === "Clinic"
                      ? styles.planActive
                      : undefined
                  }
                  aria-pressed={query.data?.plan === "Clinic"}
                  disabled={planMutation.isPending}
                  onClick={() => planMutation.mutate("Clinic")}
                >
                  <strong>Clínica</strong>
                  <span>Múltiplos médicos e funções acumuláveis.</span>
                  <small>
                    {query.data?.plan === "Clinic"
                      ? "Plano atual"
                      : "Mudar para Clínica"}
                  </small>
                </button>
              </div>
              {planMutation.isError ? (
                <InlineError>
                  {planMutation.error instanceof ApiError
                    ? planMutation.error.message
                    : "Não foi possível alterar o plano."}
                </InlineError>
              ) : null}
            </section>
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2>Análise de laudos por IA</h2>
                  <p>
                    O PDF anexado é sempre guardado no histórico do paciente. A
                    análise por IA é um passo opcional sobre ele.
                  </p>
                </div>
              </div>
              <label className={styles.toggle}>
                <input
                  type="checkbox"
                  checked={examAnalysisEnabled}
                  disabled={examAnalysisMutation.isPending}
                  onChange={(event) =>
                    examAnalysisMutation.mutate(event.target.checked)
                  }
                />
                <span>
                  Permitir análise por IA
                  <small>
                    {examAnalysisEnabled
                      ? "Quem anexa um laudo pode pedir a extração dos resultados para revisão do médico."
                      : "Os laudos são apenas guardados. Nenhum documento desta clínica é enviado para análise."}
                  </small>
                </span>
              </label>
              {examAnalysisMutation.isError ? (
                <InlineError>
                  {examAnalysisMutation.error instanceof ApiError
                    ? examAnalysisMutation.error.message
                    : "Não foi possível alterar a análise por IA."}
                </InlineError>
              ) : null}
            </section>
          </div>
        )}
      </div>
    </>
  );
}
