import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { UserRound } from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "../../api/client";
import type { CurrentUser } from "../../api/types";
import { arrivalNotice } from "../../app/arrivalNotice";
import { useNavigate } from "../../app/navigation";
import { useConfirmDiscard, useUnsavedChangesGuard } from "../../app/unsavedChanges";
import { useAuth } from "../../auth/AuthProvider";
import { isBrazil, normalizeRegion } from "../../components/address";
import { Button } from "../../components/Button";
import { ContextBar } from "../../components/ContextBar";
import { ErrorBlock, InlineError, LoadingBlock } from "../../components/Feedback";
import { Field } from "../../components/Field";
import { FormActions, FormSection } from "../../components/FormSection";
import formStyles from "../../components/FormSection.module.css";
import { RegistrationRegionSelectField } from "../../components/RegistrationRegionSelectField";
import { RqeField } from "../../components/RqeField";
import { rqeMaxLength, rqeWithoutSpecialtyMessage } from "../../components/rqe";
import { SpecialtySelectField } from "../../components/SpecialtySelectField";
import { onboardingKey } from "../onboarding/onboarding";
import { ProfilePhotoField } from "./ProfilePhotoField";
import { currentUserKey, useCurrentUser } from "./profileQueries";
import styles from "./ProfileSettings.module.css";
import { NoDoctorPracticeNote } from "./ProfileSettingsFrame";
import { profileSettingsPath } from "./profileSettingsPaths";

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
 * "Editar perfil": a edição da conta em tela própria, como "Editar cadastro" do paciente e
 * "Editar vínculo" do integrante. Sem o cartão do perfil: a linha de contexto dá o título e
 * o caminho de volta, e salvar ou cancelar devolve à visão geral de Meu perfil.
 */
export function ProfileEditPage() {
  const { session } = useAuth();
  const profile = useCurrentUser();

  return (
    <div className={styles.page}>
      {/* O voltar é um link: passa pelo aviso de alterações não salvas. */}
      <ContextBar
        currentAs="h1"
        back={{ label: "Voltar para Meu perfil", to: profileSettingsPath }}
        crumbs={[
          { label: session?.clinicName ?? "Clínica atual" },
          { label: "Meu perfil", to: profileSettingsPath },
          { label: "Editar perfil" },
        ]}
      />
      {profile.isLoading ? (
        <LoadingBlock label="Carregando seu perfil…" />
      ) : profile.isError || !profile.data ? (
        <ErrorBlock
          message="Não foi possível carregar seu perfil."
          retry={() => void profile.refetch()}
        />
      ) : (
        <AccountForm profile={profile.data} />
      )}
    </div>
  );
}

function AccountForm({ profile }: { profile: CurrentUser }) {
  const { request, updateSessionName } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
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
  // Cancelar e os links da tela só descartam o que foi digitado após confirmação.
  useUnsavedChangesGuard(isDirty);
  const confirmDiscard = useConfirmDiscard();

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
    onSuccess: (next) => {
      queryClient.setQueryData(currentUserKey, next);
      void queryClient.invalidateQueries({ queryKey: onboardingKey });
      updateSessionName(next.name);
      // Salvar volta para a visão geral e leva o aviso de sucesso.
      navigate(profileSettingsPath, arrivalNotice("Perfil atualizado."));
    },
  });

  const isDoctor = profile.role === "Doctor";
  const identityFields = (
    <>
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
        hintAs="tooltip"
        hint="Este contato pertence ao seu vínculo com a clínica atual. O acesso usa seu documento."
      />
    </>
  );

  return (
    <form
      className={styles.form}
      onSubmit={handleSubmit((values) => mutation.mutate(values))}
      noValidate
    >
      {isDoctor ? (
        // Médico: identificação e perfil médico no mesmo cartão. São campos suficientes para
        // acompanhar a altura da coluna da foto, sem deixar um vazio ao lado dela.
        <FormSection
          id="profile-identity"
          marker={<UserRound />}
          title="Identificação e perfil médico"
          info="Como você aparece para a equipe e nos atendimentos. Seu nome e sua foto são os mesmos em todas as clínicas em que você atua; o e-mail, o registro e a especialidade pertencem ao seu vínculo com esta clínica."
        >
          <div className={formStyles.withPhoto}>
            <ProfilePhotoField profile={profile} />
            <div className={formStyles.grid}>
              {identityFields}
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
              <SpecialtySelectField savedValue={profile.specialty} {...register("specialty")} />
              <RqeField hintAs="tooltip" error={errors.rqe?.message} {...register("rqe")} />
            </div>
          </div>
        </FormSection>
      ) : (
        // Quem não é médico só tem dois campos: a foto vai em faixa acima deles.
        <>
          <FormSection
            id="profile-identity"
            marker={<UserRound />}
            title="Identificação"
            info="Como você aparece para a equipe e nos atendimentos. Seu nome e sua foto são os mesmos em todas as clínicas em que você atua; os demais dados pertencem ao seu vínculo com esta clínica."
          >
            <ProfilePhotoField profile={profile} layout="row" />
            <div className={formStyles.grid}>{identityFields}</div>
          </FormSection>
          <NoDoctorPracticeNote />
        </>
      )}

      {mutation.isError ? (
        <InlineError>
          {mutation.error instanceof ApiError
            ? mutation.error.message
            : "Não foi possível salvar o perfil."}
        </InlineError>
      ) : null}

      <FormActions>
        <Button
          type="button"
          variant="secondary"
          disabled={mutation.isPending}
          onClick={() => confirmDiscard(() => navigate(profileSettingsPath))}
        >
          Cancelar
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          Salvar perfil
        </Button>
      </FormActions>
    </form>
  );
}
