import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Stethoscope, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "../../api/client";
import type { CurrentUser } from "../../api/types";
import { useUnsavedChangesGuard } from "../../app/unsavedChanges";
import { useAuth } from "../../auth/AuthProvider";
import { isBrazil, normalizeRegion } from "../../components/address";
import { Button } from "../../components/Button";
import { InlineError, SuccessNote } from "../../components/Feedback";
import { Field } from "../../components/Field";
import { FormActions, FormIntro, FormSection } from "../../components/FormSection";
import formStyles from "../../components/FormSection.module.css";
import { RegistrationRegionSelectField } from "../../components/RegistrationRegionSelectField";
import { RqeField } from "../../components/RqeField";
import { rqeMaxLength, rqeWithoutSpecialtyMessage } from "../../components/rqe";
import { SpecialtySelectField } from "../../components/SpecialtySelectField";
import { onboardingKey } from "../onboarding/onboarding";
import { ProfilePhotoField } from "./ProfilePhotoField";
import { currentUserKey } from "./profileQueries";
import styles from "./ProfileSettings.module.css";
import { NoDoctorPracticeNote, ProfileSettingsFrame } from "./ProfileSettingsFrame";

/** Mesmo limite de `UserClinic.MaxRegistrationRegionLength` no backend. */
const registrationRegionMaxLength = 20;

const profileSchema = z
  .object({
    name: z.string().trim().min(2, "Informe seu nome.").max(120),
    medicalLicense: z.string().trim().max(30).nullable(),
    medicalLicenseState: z.string().trim().max(registrationRegionMaxLength).nullable(),
    specialty: z.string().trim().max(120).nullable(),
    rqe: z.string().trim().max(rqeMaxLength).nullable(),
  })
  .refine((values) => !values.rqe || Boolean(values.specialty), {
    path: ["rqe"],
    message: rqeWithoutSpecialtyMessage,
  });

type ProfileForm = z.infer<typeof profileSchema>;

/**
 * Aba "Conta" de Meu perfil, a entrada da tela. Segue o formulário da aba Vínculo do
 * perfil em Equipe: título de painel, um cartão por assunto e as ações presas ao pé.
 */
export function ProfileSettingsPage() {
  return (
    <ProfileSettingsFrame section="account">
      {(profile) => <AccountForm profile={profile} />}
    </ProfileSettingsFrame>
  );
}

function AccountForm({ profile }: { profile: CurrentUser }) {
  const { request, updateSessionName } = useAuth();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const {
    register,
    reset,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: "",
      medicalLicense: null,
      medicalLicenseState: null,
      specialty: null,
      rqe: null,
    },
  });
  // O país do registro não é editado aqui. Sem ele, ou no Brasil, a região é a UF em lista;
  // registro de outro país guarda o texto do emissor.
  const brazilianRegistration =
    !profile.medicalLicenseCountryCode || isBrazil(profile.medicalLicenseCountryCode);
  // Com abas, trocar de seção desmonta o formulário: o que foi digitado só some após confirmação.
  useUnsavedChangesGuard(isDirty);

  // Depende só dos campos que o formulário edita: a foto é gravada à parte e atualiza o
  // perfil em cache, o que não pode desfazer o que a pessoa está digitando.
  const { name, medicalLicense, medicalLicenseState, specialty, rqe } = profile;
  useEffect(() => {
    reset({
      name,
      medicalLicense,
      medicalLicenseState: normalizeRegion(medicalLicenseState) || null,
      specialty,
      rqe: rqe ?? null,
    });
  }, [name, medicalLicense, medicalLicenseState, specialty, rqe, reset]);

  const mutation = useMutation({
    mutationFn: (values: ProfileForm) =>
      request<CurrentUser>("/users/me", {
        method: "PUT",
        body: JSON.stringify({
          name: values.name,
          medicalLicense: values.medicalLicense || null,
          medicalLicenseState: values.medicalLicenseState || null,
          specialty: values.specialty || null,
          rqe: values.rqe || null,
        }),
      }),
    onMutate: () => setSaved(false),
    onSuccess: (next) => {
      queryClient.setQueryData(currentUserKey, next);
      void queryClient.invalidateQueries({ queryKey: onboardingKey });
      updateSessionName(next.name);
      setSaved(true);
    },
  });

  return (
    <form
      className={styles.form}
      onSubmit={handleSubmit((values) => mutation.mutate(values))}
      noValidate
    >
      <FormIntro title="Editar conta">
        Seu nome e sua foto são os mesmos em todas as clínicas em que você atua. Os
        demais dados pertencem ao seu vínculo com esta clínica.
      </FormIntro>

      <FormSection
        id="profile-identity"
        marker={<UserRound />}
        title="Identificação"
        description="Como você aparece para a equipe e nos atendimentos."
      >
        <ProfilePhotoField profile={profile} />
        <div className={formStyles.grid}>
          <Field
            className={formStyles.wide}
            label="Nome"
            autoComplete="name"
            error={errors.name?.message}
            {...register("name")}
          />
          <Field
            id="profile-clinic-email"
            className={formStyles.wide}
            label="E-mail nesta clínica"
            value={profile.email}
            readOnly
            hint="Este contato pertence ao seu vínculo com a clínica atual. O acesso usa seu documento."
          />
        </div>
      </FormSection>

      {profile.role === "Doctor" ? (
        <FormSection
          id="profile-doctor"
          marker={<Stethoscope />}
          title="Perfil médico nesta clínica"
          description="Registro e apresentação pertencem ao seu vínculo com esta clínica."
        >
          <div className={formStyles.grid}>
            <Field label="Registro profissional" {...register("medicalLicense")} />
            {brazilianRegistration ? (
              <RegistrationRegionSelectField
                savedValue={profile.medicalLicenseState}
                {...register("medicalLicenseState")}
              />
            ) : (
              <Field
                label="Região do registro"
                placeholder="Região ou província"
                maxLength={registrationRegionMaxLength}
                {...register("medicalLicenseState")}
              />
            )}
            <SpecialtySelectField
              savedValue={profile.specialty}
              {...register("specialty")}
            />
            <RqeField error={errors.rqe?.message} {...register("rqe")} />
          </div>
        </FormSection>
      ) : (
        <NoDoctorPracticeNote />
      )}

      {saved ? <SuccessNote>Perfil atualizado.</SuccessNote> : null}
      {mutation.isError ? (
        <InlineError>
          {mutation.error instanceof ApiError
            ? mutation.error.message
            : "Não foi possível salvar o perfil."}
        </InlineError>
      ) : null}

      <FormActions>
        <Button type="submit" loading={mutation.isPending}>
          Salvar conta
        </Button>
      </FormActions>
    </form>
  );
}
