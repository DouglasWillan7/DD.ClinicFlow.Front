import { zodResolver } from "@hookform/resolvers/zod";
import {
  Building2,
  CalendarClock,
  IdCard,
  RotateCcw,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import {
  useConfirmDiscard,
  useUnsavedChangesGuard,
} from "../../app/unsavedChanges";
import type {
  ClinicMember,
  ClinicRole,
  HealthcarePlan,
  ScheduleDay,
  UpdateDoctorScheduleRequest,
} from "../../api/types";
import {
  documentCountries,
  documentCountryLabel,
  documentPlaceholder,
  documentTypeLabel,
  documentTypesFor,
  formatDocumentInput,
} from "../../auth/documentIdentity";
import { normalizeRegion, toBrazilianState } from "../../components/address";
import { Button } from "../../components/Button";
import { InlineError, LoadingBlock } from "../../components/Feedback";
import { Field, SelectField, TextAreaField } from "../../components/Field";
import { FormIntro, FormSection } from "../../components/FormSection";
import formStyles from "../../components/FormSection.module.css";
import { InternationalPhoneField } from "../../components/InternationalPhoneField";
import { RegistrationRegionSelectField } from "../../components/RegistrationRegionSelectField";
import { RqeField } from "../../components/RqeField";
import { SpecialtySelectField } from "../../components/SpecialtySelectField";
import { timeZoneLabel } from "../clinic/clinicTimeZone";
import { DoctorPlansEditor } from "../clinic/DoctorPlansEditor";
import {
  type ClinicDraft,
  type DoctorDraft,
  doctorSelectedIds,
  isDoctorDirty,
} from "../clinic/healthcarePlansDraft";
import {
  buildScheduleRequest,
  emptyScheduleDraft,
  type ScheduleDraft,
} from "../clinic/scheduleForm";
import { ScheduleWeekEditor } from "../clinic/ScheduleWeekEditor";
import {
  clearDoctorData,
  createClinicMemberSchema,
  hasDoctorData,
  toClinicMemberFormValue,
  toClinicMemberPayload,
  type ClinicMemberFormValue,
  type ClinicMemberPayload,
} from "./memberFormModel";
import { MemberFormSummary } from "./MemberFormSummary";
import { draftWeekSummary, plansSummary } from "./memberSummaryModel";
import { memberName } from "./teamLabels";
import styles from "./ClinicMemberForm.module.css";
import { PracticeAreasField } from "./PracticeAreasField";

/**
 * Convênios oferecidos no cadastro de um médico, que parte do padrão da clínica. Sem esta
 * prop a seção de convênios não aparece. Depois do cadastro eles têm aba própria no
 * perfil do médico.
 */
export type MemberPlansSource =
  | { status: "loading" }
  | { status: "error"; retry(): void }
  | {
      status: "ready";
      catalog: HealthcarePlan[];
      /** Convênios aceitos e padrão salvos na clínica: o teto da lista do médico. */
      clinic: ClinicDraft;
    };

const clinicDefaultPlans: DoctorDraft = { mode: "ClinicDefault", planIds: [] };

const durationOptions = [15, 20, 30, 40, 45, 60, 90, 120];

const roles: Array<{
  value: ClinicRole;
  label: string;
  description: string;
}> = [
  {
    value: "Doctor",
    label: "Médico",
    description: "Agenda, atendimento e acesso clínico autorizado.",
  },
  {
    value: "Nurse",
    label: "Enfermagem",
    description: "Agenda, preparação e apoio ao atendimento.",
  },
  {
    value: "Secretary",
    label: "Secretaria",
    description: "Agenda e dados operacionais dos pacientes.",
  },
];

/** O país do registro é digitado: vale a sigla em qualquer caixa. */
function isBrazilianRegistration(countryCode: string) {
  return countryCode.trim().toUpperCase() === "BR";
}

export function ClinicMemberForm({
  mode,
  member,
  initialRole,
  plans,
  timeZone,
  photo,
  avatar,
  pending,
  serverError,
  onCancel,
  onSubmit,
}: {
  mode: "create" | "edit";
  member?: ClinicMember;
  /**
   * Foto da pessoa, só para ver, no topo da Identificação da edição. Vem de fora porque
   * carregar a imagem depende da sessão e este formulário não.
   */
  photo?: ReactNode;
  /** A mesma foto, pequena, no cartão de resumo da edição. */
  avatar?: ReactNode;
  initialRole?: ClinicRole;
  plans?: MemberPlansSource;
  /** Fuso da clínica, só para dizer em que horário a semana é interpretada. */
  timeZone?: string;
  pending: boolean;
  serverError?: string;
  onCancel(): void;
  /**
   * `schedule` e `plans` só existem no cadastro e só vêm quando foram alterados; na
   * edição a disponibilidade e os convênios são abas do perfil, com salvar próprio.
   */
  onSubmit(
    payload: ClinicMemberPayload,
    schedule?: UpdateDoctorScheduleRequest,
    plans?: DoctorDraft,
  ): void;
}) {
  const [pendingRole, setPendingRole] = useState<Exclude<ClinicRole, "Doctor">>();
  // A semana e os convênios só entram no cadastro: no perfil do médico são abas.
  const withScheduling = mode === "create";
  const [draft, setDraft] = useState<ScheduleDraft>(emptyScheduleDraft);
  const [scheduleDirty, setScheduleDirty] = useState(false);
  const [scheduleError, setScheduleError] = useState<string>();
  // Sem rascunho a seção mostra o padrão da clínica; ele só nasce quando alguém mexe.
  const [plansDraft, setPlansDraft] = useState<DoctorDraft | null>(null);
  const readyPlans = withScheduling && plans?.status === "ready" ? plans : undefined;
  const currentPlans = plansDraft ?? clinicDefaultPlans;
  const plansDirty = Boolean(
    readyPlans && isDoctorDirty(currentPlans, clinicDefaultPlans, readyPlans.clinic),
  );
  // Na edição a duração mora na aba Disponibilidade e segue gravada no vínculo. Aqui ela
  // só aparece quando falta para o vínculo ser de médico: promoção a médico ou dados
  // médicos removidos neste formulário.
  const [doctorDataCleared, setDoctorDataCleared] = useState(false);
  const durationInProfile =
    mode === "edit" &&
    (!member?.doctorProfile?.defaultAppointmentDurationMinutes || doctorDataCleared);
  const {
    control,
    register,
    handleSubmit,
    getValues,
    reset,
    setValue,
    formState: { errors, isDirty },
  } = useForm<ClinicMemberFormValue>({
    resolver: zodResolver(createClinicMemberSchema(mode)),
    defaultValues: {
      ...toClinicMemberFormValue(member),
      role: member?.role ?? initialRole ?? "Secretary",
    },
  });
  // Cancelar e os links do menu só descartam o que foi digitado após confirmação.
  useUnsavedChangesGuard(isDirty || scheduleDirty || plansDirty);
  const confirmDiscard = useConfirmDiscard();
  const [countryCode, documentType, role, durationValue, registrationCountryCode] = useWatch({
    control,
    name: [
      "countryCode",
      "documentType",
      "role",
      "defaultAppointmentDurationMinutes",
      "professionalRegistrationCountryCode",
    ],
  });
  const savedRegion = normalizeRegion(member?.doctorProfile?.professionalRegistrationRegion);

  function changeDraft(
    day: ScheduleDay,
    transform: (intervals: ScheduleDraft[ScheduleDay]) => ScheduleDraft[ScheduleDay],
  ) {
    setDraft((current) => ({ ...current, [day]: transform(current[day]) }));
    setScheduleDirty(true);
    setScheduleError(undefined);
  }

  function submit(value: ClinicMemberFormValue) {
    const payload = toClinicMemberPayload(value, mode);
    if (!withScheduling || value.role !== "Doctor") {
      onSubmit(payload);
      return;
    }
    // Convênios só vão junto quando mudaram, já limitados ao que a clínica aceita.
    const plansRequest: DoctorDraft | undefined =
      readyPlans && plansDirty
        ? {
            mode: currentPlans.mode,
            planIds:
              currentPlans.mode === "Custom"
                ? doctorSelectedIds(currentPlans, readyPlans.clinic)
                : [],
          }
        : undefined;
    const send = (scheduleRequest?: UpdateDoctorScheduleRequest) =>
      plansRequest
        ? onSubmit(payload, scheduleRequest, plansRequest)
        : scheduleRequest
          ? onSubmit(payload, scheduleRequest)
          : onSubmit(payload);
    // Valida mesmo sem mudança na semana: uma duração maior pode deixar um período curto.
    const result = buildScheduleRequest(
      draft,
      Number(value.defaultAppointmentDurationMinutes),
    );
    if (!result.request) {
      setScheduleError(result.error);
      return;
    }
    setScheduleError(undefined);
    send(scheduleDirty ? result.request : undefined);
  }

  function chooseRole(nextRole: ClinicRole) {
    const current = getValues();
    if (
      current.role === "Doctor" &&
      nextRole !== "Doctor" &&
      hasDoctorData(current)
    ) {
      setPendingRole(nextRole);
      return;
    }
    setValue("role", nextRole, { shouldDirty: true, shouldValidate: true });
  }

  function confirmRoleChange() {
    if (!pendingRole) return;
    reset(clearDoctorData(getValues(), pendingRole), { keepDirty: true });
    setDoctorDataCleared(true);
    setPendingRole(undefined);
  }

  // Documento do cadastro na edição: inteiro e no formato do tipo (CPF com pontos e traço).
  const identityDocument = member?.document
    ? formatDocumentInput(
        member.documentCountryCode ?? "",
        member.documentType ?? "",
        member.document,
      )
    : member?.documentMasked;

  // Máscara do documento: só o CPF tem formato fixo. Entra pelo setValue porque o campo é do
  // react-hook-form, que já leu o valor quando estes onChange rodam.
  function maskDocument() {
    const current = getValues("document");
    const formatted = formatDocumentInput(
      getValues("countryCode"),
      getValues("documentType"),
      current,
    );
    if (formatted !== current) setValue("document", formatted);
  }

  const country = register("countryCode", {
    onChange: (event) => {
      const nextCountry = event.target.value as string;
      const availableTypes = documentTypesFor(nextCountry);
      if (!availableTypes.some((type) => type.code === getValues("documentType"))) {
        setValue("documentType", availableTypes[0].code);
      }
      // Trocar o país ou o tipo refaz a máscara sobre o que já foi digitado.
      maskDocument();
    },
  });

  // Registro do Brasil escolhe a UF em lista. Ao voltar para o Brasil só fica o que a lista
  // tem: uma sigla ou a região que já estava gravada.
  const registrationCountry = register("professionalRegistrationCountryCode", {
    onChange: (event) => {
      if (!isBrazilianRegistration(event.target.value as string)) return;
      const region = normalizeRegion(getValues("professionalRegistrationRegion"));
      setValue(
        "professionalRegistrationRegion",
        region === savedRegion ? region : toBrazilianState(region),
      );
    },
  });

  return (
    <form
      className={styles.form}
      onSubmit={handleSubmit(submit)}
      noValidate
    >
      <div className={styles.sections}>
        {/* O título é o h1 da linha de contexto da tela, no cadastro e na edição. */}
        <FormIntro>
          O papel define a hierarquia operacional. A administração é uma
          permissão independente.
          {mode === "edit"
            ? " A identidade e o documento não mudam neste vínculo."
            : null}
        </FormIntro>

        {mode === "create" ? (
          <FormSection
            id="member-identity"
            marker={<UserRound />}
            title="Identificação"
            description="O documento localiza ou cria a pessoa sem usar e-mail como login."
          >
            <div className={formStyles.grid}>
              <Field
                className={formStyles.wide}
                label="Nome completo"
                autoComplete="name"
                error={errors.name?.message}
                {...register("name")}
              />
              <SelectField label="País do documento" {...country}>
                {documentCountries.map((option) => (
                  <option key={option.code} value={option.code}>{option.label}</option>
                ))}
              </SelectField>
              <SelectField
                label="Tipo de documento"
                {...register("documentType", { onChange: maskDocument })}
              >
                {documentTypesFor(countryCode).map((option) => (
                  <option key={option.code} value={option.code}>{option.label}</option>
                ))}
              </SelectField>
              <Field
                className={formStyles.wide}
                label="Documento"
                inputMode={countryCode === "BR" && documentType === "CPF" ? "numeric" : "text"}
                placeholder={documentPlaceholder(countryCode, documentType)}
                error={errors.document?.message}
                {...register("document", { onChange: maskDocument })}
              />
            </div>
          </FormSection>
        ) : (
          // Os mesmos campos do cadastro, só para leitura: a identidade é da pessoa, vale em todas
          // as clínicas e não muda por este vínculo. O documento aparece inteiro para quem
          // administra a clínica; de uma API anterior ele chega só com parte escondida.
          <FormSection
            id="member-identity"
            marker={<UserRound />}
            title="Identificação"
            description="Dados do cadastro da pessoa. São os mesmos em todas as clínicas em que ela atua e não mudam por este vínculo."
          >
            {photo}
            <div className={formStyles.grid}>
              <Field
                className={formStyles.wide}
                label="Nome completo"
                value={member?.displayName ?? ""}
                readOnly
              />
              {identityDocument ? (
                <>
                  <Field
                    label="País do documento"
                    value={documentCountryLabel(member?.documentCountryCode ?? "")}
                    readOnly
                  />
                  <Field
                    label="Tipo de documento"
                    value={documentTypeLabel(member?.documentCountryCode ?? "", member?.documentType ?? "")}
                    readOnly
                  />
                  <Field
                    className={formStyles.wide}
                    label="Documento"
                    value={identityDocument}
                    readOnly
                    hint={
                      member?.document
                        ? "O documento é o acesso da pessoa ao sistema."
                        : "O documento é o acesso da pessoa ao sistema, por isso aparece só em parte."
                    }
                  />
                </>
              ) : null}
            </div>
          </FormSection>
        )}

        <FormSection
          id="member-context"
          marker={<Building2 />}
          title="Dados nesta clínica"
          description="E-mail e telefone podem ser diferentes em cada clínica."
        >
          <div className={formStyles.grid}>
            <Field
              label="E-mail na clínica"
              type="email"
              autoComplete="email"
              error={errors.email?.message}
              {...register("email")}
            />
            <Controller
              control={control}
              name="phone"
              render={({ field }) => (
                <InternationalPhoneField
                  name={field.name}
                  value={field.value}
                  label="Telefone"
                  countrySelectLabel="País ou região do telefone"
                  hint="Armazenado em formato internacional: DDI, código de área e número."
                  error={errors.phone?.message}
                  onBlur={field.onBlur}
                  onChange={field.onChange}
                />
              )}
            />
          </div>
        </FormSection>

        <FormSection
          id="member-access"
          marker={<ShieldCheck />}
          title="Papel e administração"
          description="Escolha exatamente um papel na hierarquia."
        >
          <fieldset className={styles.roleFieldset}>
            <legend className="srOnly">Papel na clínica</legend>
            {roles.map((option) => (
              <label key={option.value} className={styles.roleOption}>
                <input
                  type="radio"
                  name="clinic-role"
                  value={option.value}
                  checked={role === option.value}
                  disabled={pending}
                  onChange={() => chooseRole(option.value)}
                />
                <span className={styles.radioMark} aria-hidden="true" />
                <span>
                  <strong>{option.label}</strong>
                  <small>{option.description}</small>
                </span>
              </label>
            ))}
          </fieldset>

          <label className={styles.adminOption}>
            <input
              type="checkbox"
              disabled={pending || member?.isOwner}
              {...register("isAdmin")}
            />
            <span className={styles.adminIcon} aria-hidden="true"><ShieldCheck /></span>
            <span>
              <strong>Administrador da clínica</strong>
              <small>Gerencia equipe e configurações; não concede acesso clínico.</small>
            </span>
          </label>
          {member?.isOwner ? (
            <p className={styles.ownerNote}>
              O proprietário precisa permanecer ativo e administrador da clínica.
            </p>
          ) : null}
        </FormSection>

        {role === "Doctor" ? (
          <FormSection
            id="member-doctor"
            marker={<Stethoscope />}
            title="Perfil médico nesta clínica"
            description="Registro e apresentação pertencem a este vínculo."
          >
            <div className={formStyles.grid}>
              <Field label="Conselho profissional" placeholder="CRM" {...register("professionalAuthority")} />
              <Field label="Número do registro" {...register("professionalRegistrationNumber")} />
              {isBrazilianRegistration(registrationCountryCode) ? (
                <RegistrationRegionSelectField
                  savedValue={savedRegion}
                  {...register("professionalRegistrationRegion")}
                />
              ) : (
                <Field
                  label="Região do registro"
                  placeholder="Região ou província"
                  {...register("professionalRegistrationRegion")}
                />
              )}
              <Field
                label="País do registro"
                maxLength={2}
                placeholder="BR"
                {...registrationCountry}
              />
              <SpecialtySelectField
                savedValue={member?.doctorProfile?.specialty}
                {...register("specialty")}
              />
              <RqeField error={errors.rqe?.message} {...register("rqe")} />
              <Controller
                control={control}
                name="practiceAreas"
                render={({ field }) => (
                  <PracticeAreasField
                    className={formStyles.wide}
                    value={field.value}
                    error={errors.practiceAreas?.message}
                    onChange={field.onChange}
                  />
                )}
              />
              <TextAreaField
                className={formStyles.wide}
                label="Biografia profissional"
                rows={4}
                maxLength={600}
                {...register("bio")}
              />
              {durationInProfile ? (
                <SelectField
                  label="Duração padrão da consulta"
                  hint="Os horários de atendimento ficam na aba Disponibilidade, depois de salvar."
                  error={errors.defaultAppointmentDurationMinutes?.message}
                  {...register("defaultAppointmentDurationMinutes")}
                >
                  <option value="">Selecionar</option>
                  {durationOptions.map((minutes) => (
                    <option key={minutes} value={minutes}>{minutes} minutos</option>
                  ))}
                </SelectField>
              ) : null}
            </div>
          </FormSection>
        ) : null}

        {withScheduling && role === "Doctor" ? (
          <FormSection
            id="member-availability"
            marker={<CalendarClock />}
            title="Disponibilidade de atendimento"
            description={`Semana padrão do médico nesta clínica${
              timeZone ? `, no fuso de ${timeZoneLabel(timeZone)}` : ""
            }. Ausências e férias são bloqueadas direto na Agenda.`}
          >
            <div className={formStyles.grid}>
              <SelectField
                label="Duração padrão da consulta"
                error={errors.defaultAppointmentDurationMinutes?.message}
                {...register("defaultAppointmentDurationMinutes", {
                  onChange: () => setScheduleError(undefined),
                })}
              >
                <option value="">Selecionar</option>
                {durationOptions.map((minutes) => (
                  <option key={minutes} value={minutes}>{minutes} minutos</option>
                ))}
              </SelectField>
            </div>
            <ScheduleWeekEditor
              draft={draft}
              duration={Number(durationValue) || 30}
              disabled={pending}
              onChange={changeDraft}
            />
            <p className={styles.scheduleNote}>
              Os horários passam a ser oferecidos na agenda quando o convite for aceito.
            </p>
            {scheduleError ? <InlineError>{scheduleError}</InlineError> : null}
          </FormSection>
        ) : null}

        {withScheduling && role === "Doctor" && plans ? (
          <FormSection
            id="member-plans"
            marker={<IdCard />}
            title="Convênios"
            description="Quais convênios o médico atende nesta clínica. É a lista oferecida ao agendar uma consulta com ele."
          >
            {plans.status === "loading" ? (
              <LoadingBlock label="Carregando os convênios…" />
            ) : plans.status === "error" ? (
              <div className={styles.scheduleUnavailable}>
                <InlineError>
                  Não foi possível carregar os convênios. O restante do vínculo pode ser
                  salvo normalmente.
                </InlineError>
                <Button type="button" variant="secondary" onClick={plans.retry}>
                  <RotateCcw size={16} aria-hidden="true" />
                  Tentar novamente
                </Button>
              </div>
            ) : (
              <>
                <DoctorPlansEditor
                  doctorName="este médico"
                  plans={plans.catalog}
                  clinic={plans.clinic}
                  draft={currentPlans}
                  savedCustomPlanIds={null}
                  disabled={pending}
                  listHeadingAs="h4"
                  onChange={setPlansDraft}
                />
                <p className={styles.scheduleNote}>
                  Os convênios passam a ser oferecidos na agenda quando o convite for aceito.
                </p>
              </>
            )}
          </FormSection>
        ) : null}

        {pendingRole ? (
          <section
            className={styles.confirmation}
            role="alertdialog"
            aria-labelledby="remove-doctor-data-title"
          >
            <div>
              <strong id="remove-doctor-data-title">Remover dados médicos?</strong>
              <p>
                Registro, especialidade, áreas, biografia e duração serão removidos
                deste vínculo ao alterar o papel.
              </p>
            </div>
            <div className={styles.confirmationActions}>
              <Button type="button" variant="secondary" onClick={() => setPendingRole(undefined)}>
                Manter como médico
              </Button>
              <Button type="button" variant="danger" onClick={confirmRoleChange}>
                Alterar e remover
              </Button>
            </div>
          </section>
        ) : null}

      </div>

      {/* Resumo e ações acompanham a rolagem ao lado das seções; em telas menores o resumo
          fecha o formulário e as ações ficam presas ao pé da tela. */}
      <aside className={styles.side} aria-label="Resumo e ações">
        <MemberFormSummary
          control={control}
          mode={mode}
          fallbackName={member ? memberName(member) : "Novo integrante"}
          avatar={avatar}
          scheduling={
            withScheduling
              ? {
                  week: draftWeekSummary(draft),
                  plans: readyPlans
                    ? plansSummary(
                        currentPlans,
                        doctorSelectedIds(currentPlans, readyPlans.clinic).length,
                      )
                    : undefined,
                }
              : undefined
          }
        />

        {serverError ? <InlineError>{serverError}</InlineError> : null}

        <div className={styles.sideActions}>
          <Button type="submit" loading={pending}>
            {mode === "create" ? "Adicionar integrante" : "Salvar vínculo"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => confirmDiscard(onCancel)}
          >
            Cancelar
          </Button>
        </div>
      </aside>
    </form>
  );
}
