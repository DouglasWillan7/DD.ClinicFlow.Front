import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronRight,
  Clock3,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  UsersRound,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ApiError } from "../../api/client";
import type {
  ClinicMember,
  ClinicMembershipInvitationStatus,
  ClinicMembershipInvitationSummary,
  ClinicHealthcarePlans,
  ClinicRole,
  DoctorSchedule,
  HealthcarePlan,
  UpdateDoctorScheduleRequest,
  UserClinicHealthcarePlans,
  UserClinicStatus,
} from "../../api/types";
import {
  Redirect,
  useLocation,
  useNavigate,
  useSearchParams,
} from "../../app/navigation";
import { useAuth } from "../../auth/AuthProvider";
import { can } from "../../auth/permissions";
import { roleLabels } from "../../auth/roles";
import { Button } from "../../components/Button";
import { ContextBar } from "../../components/ContextBar";
import {
  EmptyState,
  ErrorBlock,
  InlineError,
  LoadingBlock,
  SuccessNote,
} from "../../components/Feedback";
import { FilterChips } from "../../components/FilterChips";
import { ListSearch } from "../../components/ListSearch";
import list from "../../components/RecordList.module.css";
import { RowMark } from "../../components/RowMark";
import { StatusBadge } from "../../components/StatusBadge";
import { ClinicMemberForm, type MemberPlansSource } from "./ClinicMemberForm";
import type { ClinicMemberPayload } from "./memberFormModel";
import { MemberOverview } from "./MemberOverview";
import { MemberPhotoField, MemberSummaryAvatar } from "./MemberPhotoField";
import { MemberProfileHeader } from "./MemberProfileHeader";
import {
  hasDoctorSections,
  memberProfilePath,
  parseMemberProfilePath,
  teamPath,
  type MemberProfileSection,
} from "./memberProfilePaths";
import {
  memberName,
  statusBadges,
  statusLabels,
} from "./teamLabels";
import { onboardingKey } from "../onboarding/onboarding";
import {
  formatDateTimeInZone,
  timeZoneLabel,
  useClinicTimeZone,
} from "../clinic/clinicTimeZone";
import { DoctorAbsencesPanel } from "../clinic/DoctorAbsencesPanel";
import { DoctorPlansPanel } from "../clinic/DoctorPlansPanel";
import { DoctorSchedulePanel } from "../clinic/DoctorSchedulePanel";
import {
  clinicHealthcarePlansKey,
  clinicMembersSummaryKey,
  doctorHealthcarePlansKey,
  healthcarePlanCatalogKey,
} from "../clinic/healthcarePlanQueries";
import {
  clinicDraftFromSaved,
  type DoctorDraft,
} from "../clinic/healthcarePlansDraft";
import styles from "./TeamPage.module.css";

const roleFilterOptions: { value: ClinicRole | "All"; label: string }[] = [
  { value: "All", label: "Todos" },
  { value: "Doctor", label: "Médicos" },
  { value: "Nurse", label: "Enfermagem" },
  { value: "Secretary", label: "Secretaria" },
];

const statusReasons: Record<UserClinicStatus, string> = {
  Pending: "Alteração para pendente pela gestão de equipe",
  Active: "Reativação administrativa pela gestão de equipe",
  Suspended: "Suspensão administrativa pela gestão de equipe",
  Inactive: "Inativação administrativa pela gestão de equipe",
};

const invitationStatusLabels: Record<
  ClinicMembershipInvitationStatus,
  string
> = {
  Queued: "Envio aguardando",
  Sent: "Convite enviado",
  Retrying: "Nova tentativa agendada",
  Failed: "Falha na entrega",
  Expired: "Convite expirado",
  Cancelled: "Convite cancelado",
  Accepted: "Convite aceito",
};

function invitationDate(value: string, timeZone: string) {
  return (
    formatDateTimeInZone(value, timeZone, { dateStyle: "long", timeStyle: "short" }) ??
    "data indisponível"
  );
}

function invitationTiming(invitation: ClinicMembershipInvitationSummary, timeZone: string) {
  const prefix =
    invitation.status === "Expired"
      ? "Expirou em"
      : invitation.status === "Accepted" || invitation.status === "Cancelled"
        ? "Validade até"
        : "Expira em";
  return `${prefix} ${invitationDate(invitation.expiresAtUtc, timeZone)}`;
}

interface WaitingConfirmation {
  /** O convite não chega mais ao integrante: falhou, expirou, foi cancelado ou não existe. */
  needsNewInvitation: boolean;
  detail: string;
}

/**
 * Nenhum contato confirmado. Na lista isso vira só um ícone; o estado do convite vai no
 * tooltip, e o ícone muda quando é preciso reenviar.
 */
function waitingConfirmation(
  member: ClinicMember,
  timeZone: string,
): WaitingConfirmation | undefined {
  if (member.emailConfirmedAtUtc || member.phoneConfirmedAtUtc) return undefined;
  if (member.status !== "Pending") {
    return { needsNewInvitation: false, detail: "Nenhum contato deste vínculo foi confirmado." };
  }
  const invitation = member.invitation;
  if (!invitation) {
    return {
      needsNewInvitation: true,
      detail: "Nenhum convite emitido. Reenvie o convite para o e-mail atual.",
    };
  }
  const to = invitation.destinationMasked;
  const expires = invitationDate(invitation.expiresAtUtc, timeZone);
  switch (invitation.status) {
    case "Failed":
      return {
        needsNewInvitation: true,
        detail: `A entrega do convite para ${to} falhou. Reenvie o convite.`,
      };
    case "Expired":
      return {
        needsNewInvitation: true,
        detail: `O convite expirou em ${expires}. Reenvie o convite.`,
      };
    case "Cancelled":
      return {
        needsNewInvitation: true,
        detail: "O convite foi cancelado. Reenvie para mandar um novo link.",
      };
    case "Queued":
      return {
        needsNewInvitation: false,
        detail: `Convite sendo enviado para ${to}. Expira em ${expires}.`,
      };
    case "Retrying":
      return {
        needsNewInvitation: false,
        detail: `Nova tentativa de envio para ${to} agendada. Expira em ${expires}.`,
      };
    case "Accepted":
      return { needsNewInvitation: false, detail: "Convite aceito." };
    case "Sent":
      return {
        needsNewInvitation: false,
        detail: `Convite enviado para ${to}. Expira em ${expires}.`,
      };
  }
}

/**
 * Ícone com tooltip ao lado do nome. O texto vai no nome acessível; o tooltip é só visual e
 * abre no mouse ou no foco (o toque no celular foca o ícone).
 */
function WaitingConfirmationIcon({ needsNewInvitation, detail }: WaitingConfirmation) {
  return (
    <RowMark
      standalone
      tone={needsNewInvitation ? "warning" : "neutral"}
      icon={needsNewInvitation ? TriangleAlert : Clock3}
      label="Aguardando confirmação"
      detail={detail}
    />
  );
}

function safeInvitationError(error: unknown, action: "reissue" | "cancel") {
  if (error instanceof ApiError && error.status === 429) {
    const seconds = error.retryAfterSeconds ?? 30;
    return `Aguarde ${seconds} segundos antes de reenviar.`;
  }
  if (error instanceof ApiError && error.status === 403) {
    return "Você não tem permissão para administrar este convite.";
  }
  if (error instanceof ApiError && (error.status === 409 || error.status === 410)) {
    return "O estado deste convite mudou. Atualize a equipe e tente novamente.";
  }
  return action === "reissue"
    ? "Não foi possível reenviar o convite."
    : "Não foi possível cancelar o convite.";
}

function canCancelInvitation(invitation?: ClinicMembershipInvitationSummary | null) {
  return Boolean(
    invitation &&
      ["Queued", "Sent", "Retrying", "Failed"].includes(invitation.status),
  );
}

function clinicMembersKey(clinicId: string) {
  return ["clinic", clinicId, "memberships"] as const;
}

// Mesma chave do cartão de disponibilidade (DoctorSchedulePanel), que edita a mesma agenda.
function doctorScheduleKey(doctorUserId: string) {
  return ["doctor-schedule", doctorUserId] as const;
}

type EditorState =
  | { mode: "create" }
  | { mode: "edit"; member: ClinicMember; section: MemberProfileSection };

// O cadastro mora na URL (`?vinculo=novo`) e o perfil tem rota própria por aba: assim
// "Equipe" no menu e o Voltar do navegador devolvem a listagem. Um `?vinculo=<id>`
// antigo é levado ao perfil.
const EDITOR_PARAM = "vinculo";
const NEW_MEMBER = "novo";

/** Situação do vínculo que adia a oferta dos horários e convênios na agenda. */
function schedulingNote(member: ClinicMember, subject: "Os horários" | "Os convênios") {
  if (member.status === "Pending") {
    return `${subject} passam a ser oferecidos na agenda quando o convite for aceito.`;
  }
  if (member.status !== "Active") {
    return `${subject} voltam a ser oferecidos na agenda quando o vínculo for reativado.`;
  }
  return undefined;
}

/** Parte do vínculo gravada depois dele, por rota própria, e que pode falhar sozinha. */
interface SecondarySaveFailure {
  reason?: string;
}

interface SecondarySaveFailures {
  schedule?: SecondarySaveFailure;
  plans?: SecondarySaveFailure;
}

function hasFailure(failures: SecondarySaveFailures) {
  return Boolean(failures.schedule || failures.plans);
}

/** Integrante criado, horários ou convênios não: diz o que ficou de fora e onde retomar. */
function partialSaveWarning(failures: SecondarySaveFailures) {
  const missing =
    failures.schedule && failures.plans
      ? "os horários e os convênios"
      : failures.schedule
        ? "os horários"
        : "os convênios";
  const target =
    failures.schedule && failures.plans
      ? "a disponibilidade e os convênios"
      : failures.schedule
        ? "a disponibilidade"
        : "os convênios";
  const reasons = [...new Set([failures.schedule?.reason, failures.plans?.reason])];
  return [
    `Integrante adicionado e convite enviado por e-mail, mas ${missing} não foram salvos.`,
    ...reasons,
    `Defina ${target} nas abas do perfil e salve novamente.`,
  ]
    .filter(Boolean)
    .join(" ");
}

function safeError(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

export function TeamPage({
  initialMode,
  initialRole,
}: {
  initialMode?: "create";
  initialRole?: ClinicRole;
}) {
  const { request, session, refreshSession } = useAuth();
  const timeZone = useClinicTimeZone();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const editorParam = initialMode === "create" ? NEW_MEMBER : params.get(EDITOR_PARAM);
  const profileRoute = parseMemberProfilePath(pathname);
  const clinicId = session?.clinicId ?? "";
  // Remonta o formulário depois de salvar, para ele voltar a ficar "sem alterações".
  const [formRevision, setFormRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<ClinicRole | "All">("All");
  const [feedback, setFeedback] = useState<string>();
  // Integrante criado, horários ou convênios não: é aviso, não sucesso, e fica até a
  // próxima tentativa.
  const [partialWarning, setPartialWarning] = useState<string>();
  const [cancelCandidate, setCancelCandidate] = useState<string>();
  const [cooldown, setCooldown] = useState<{
    userClinicId: string;
    until: number;
  }>();
  const [cooldownClock, setCooldownClock] = useState(() => Date.now());

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setCooldownClock(now);
      if (now >= cooldown.until) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const query = useQuery({
    queryKey: clinicMembersKey(clinicId),
    queryFn: () => request<ClinicMember[]>(`/clinics/${clinicId}/members`),
    enabled: Boolean(clinicId),
  });

  const members = useMemo(() => query.data ?? [], [query.data]);
  const profileMember = profileRoute
    ? members.find((item) => item.userClinicId === profileRoute.userClinicId)
    : undefined;
  const editor: EditorState | undefined =
    editorParam === NEW_MEMBER
      ? { mode: "create" }
      : profileRoute && profileMember
        ? { mode: "edit", member: profileMember, section: profileRoute.section }
        : undefined;

  // Trocar de aba no mesmo perfil leva junto o aviso da aba anterior; chegar ao perfil
  // vindo do cadastro mantém o aviso de horários ou convênios que ficaram de fora.
  const profileKey = profileRoute
    ? `${profileRoute.userClinicId}:${profileRoute.section}`
    : undefined;
  const [shownProfileKey, setShownProfileKey] = useState(profileKey);
  // Salvar o vínculo volta para a visão geral e leva o aviso de sucesso junto.
  const [keepNoticeOnce, setKeepNoticeOnce] = useState(false);
  if (profileKey !== shownProfileKey) {
    setShownProfileKey(profileKey);
    if (keepNoticeOnce) {
      setKeepNoticeOnce(false);
    } else if (profileKey && shownProfileKey) {
      setFeedback(undefined);
      setPartialWarning(undefined);
    }
  }

  // Só o cadastro escolhe convênios junto com o vínculo; no perfil eles têm aba própria.
  const creating = editor?.mode === "create";
  const planCatalog = useQuery({
    queryKey: healthcarePlanCatalogKey,
    queryFn: () => request<HealthcarePlan[]>("/healthcare-plans"),
    enabled: creating,
  });
  const clinicPlans = useQuery({
    queryKey: clinicHealthcarePlansKey,
    queryFn: () =>
      request<ClinicHealthcarePlans>("/clinics/current/healthcare-plans"),
    enabled: creating,
  });
  const plansSource: MemberPlansSource | undefined = !creating
    ? undefined
    : planCatalog.isLoading || clinicPlans.isLoading
      ? { status: "loading" }
      : !planCatalog.data || !clinicPlans.data
        ? {
            status: "error",
            retry: () => {
              void planCatalog.refetch();
              void clinicPlans.refetch();
            },
          }
        : {
            status: "ready",
            catalog: planCatalog.data,
            clinic: clinicDraftFromSaved(clinicPlans.data),
          };

  // A resposta da API entra na lista em cache na hora; o editor lê o vínculo dali.
  function storeMember(updated: ClinicMember) {
    queryClient.setQueryData<ClinicMember[]>(
      clinicMembersKey(clinicId),
      (current) =>
        current?.map((item) =>
          item.userClinicId === updated.userClinicId ? updated : item,
        ),
    );
  }

  /** Grava a semana depois do vínculo; em vez de lançar, devolve a falha e o motivo da API. */
  async function saveSchedule(
    doctorUserId: string,
    payload: UpdateDoctorScheduleRequest,
  ): Promise<SecondarySaveFailure | undefined> {
    try {
      const saved = await request<DoctorSchedule>(
        `/doctors/${doctorUserId}/schedule`,
        { method: "PUT", body: JSON.stringify(payload) },
      );
      queryClient.setQueryData(doctorScheduleKey(doctorUserId), saved);
      void queryClient.invalidateQueries({ queryKey: ["availability", doctorUserId] });
      return undefined;
    } catch (error) {
      return { reason: error instanceof ApiError ? error.message : undefined };
    }
  }

  /** Grava os convênios depois do vínculo, com a mesma tolerância a falha dos horários. */
  async function savePlans(
    userClinicId: string,
    draft: DoctorDraft,
  ): Promise<SecondarySaveFailure | undefined> {
    try {
      const saved = await request<UserClinicHealthcarePlans>(
        `/clinics/${clinicId}/members/${userClinicId}/healthcare-plans`,
        {
          method: "PUT",
          body: JSON.stringify({
            mode: draft.mode,
            healthcarePlanIds: draft.mode === "Custom" ? draft.planIds : [],
          }),
        },
      );
      queryClient.setQueryData(doctorHealthcarePlansKey(userClinicId), saved);
      // Modo e contagem aparecem em Configuração › Convênios e no novo agendamento.
      void queryClient.invalidateQueries({ queryKey: clinicMembersSummaryKey });
      void queryClient.invalidateQueries({ queryKey: ["new-appointment"] });
      return undefined;
    } catch (error) {
      return { reason: error instanceof ApiError ? error.message : undefined };
    }
  }

  /**
   * A semana salva na aba Disponibilidade grava também a duração do vínculo; a cópia em
   * cache acompanha, para a aba Vínculo não regravar a duração antiga ao salvar.
   */
  function storeScheduleDuration(member: ClinicMember, saved: DoctorSchedule) {
    queryClient.setQueryData<ClinicMember[]>(
      clinicMembersKey(clinicId),
      (current) =>
        current?.map((item) =>
          item.userClinicId === member.userClinicId && item.doctorProfile
            ? {
                ...item,
                doctorProfile: {
                  ...item.doctorProfile,
                  defaultAppointmentDurationMinutes: saved.slotDurationMinutes,
                },
              }
            : item,
        ),
    );
    void queryClient.invalidateQueries({ queryKey: clinicMembersSummaryKey });
    setPartialWarning(undefined);
  }

  function openEditor(target: string) {
    setFeedback(undefined);
    setPartialWarning(undefined);
    save.reset();
    changeStatus.reset();
    navigate(
      target === NEW_MEMBER
        ? `${teamPath}?${EDITOR_PARAM}=${NEW_MEMBER}`
        : memberProfilePath(target),
    );
  }

  const save = useMutation({
    // No cadastro o vínculo é gravado primeiro: a agenda e os convênios pertencem a ele e
    // só existem depois dele. Falha nos horários ou nos convênios não desfaz o vínculo;
    // vira aviso em `onSuccess`. Na edição eles são abas do perfil, com salvar próprio.
    mutationFn: async ({
      payload,
      schedule: schedulePayload,
      plans: plansPayload,
    }: {
      payload: ClinicMemberPayload;
      schedule?: UpdateDoctorScheduleRequest;
      plans?: DoctorDraft;
    }) => {
      if (!editor) throw new Error("Nenhum vínculo selecionado.");
      if (editor.mode === "create") {
        const created = await request<
          { userId: string; userClinicId: string } | undefined
        >(
          `/clinics/${clinicId}/members`,
          { method: "POST", body: JSON.stringify(payload) },
        );
        // Sem os identificadores do novo vínculo não há onde gravar a semana e os convênios.
        const failures: SecondarySaveFailures = {
          schedule: !schedulePayload
            ? undefined
            : created?.userId
              ? await saveSchedule(created.userId, schedulePayload)
              : {},
          plans: !plansPayload
            ? undefined
            : created?.userClinicId
              ? await savePlans(created.userClinicId, plansPayload)
              : {},
        };
        return { kind: "created" as const, created, failures };
      }
      const previousRole = editor.member.role;
      const member = await request<ClinicMember>(
        `/clinics/${clinicId}/members/${editor.member.userClinicId}`,
        { method: "PUT", body: JSON.stringify(payload) },
      );
      // Mudar o próprio vínculo pode invalidar o token.
      let sessionRefreshFailed = false;
      if (member.userClinicId === session?.userClinicId) {
        try {
          await refreshSession();
        } catch {
          sessionRefreshFailed = true;
        }
      }
      return { kind: "updated" as const, member, previousRole, sessionRefreshFailed };
    },
    onMutate: () => setPartialWarning(undefined),
    onSuccess: async (result, variables) => {
      save.reset();
      if (result.kind === "created") {
        if (hasFailure(result.failures)) {
          // Reenviar o cadastro criaria o integrante de novo: a correção continua na edição.
          setFeedback(undefined);
          setPartialWarning(partialSaveWarning(result.failures));
          await queryClient.invalidateQueries({
            queryKey: clinicMembersKey(clinicId),
          });
          // Abre a aba do que ficou de fora; os horários primeiro, quando os dois faltam.
          navigate(
            result.created?.userClinicId
              ? memberProfilePath(
                  result.created.userClinicId,
                  result.failures.schedule ? "availability" : "plans",
                )
              : teamPath,
          );
        } else {
          // A API envia o convite junto com o cadastro: não há passo manual.
          setFeedback(
            `Integrante adicionado. O convite está sendo enviado para ${variables.payload.email}.`,
          );
          navigate(teamPath);
        }
      } else {
        storeMember(result.member);
        // A duração do vínculo é a mesma da semana: a agenda em cache pode ter mudado.
        void queryClient.invalidateQueries({
          queryKey: doctorScheduleKey(result.member.userId),
        });
        const becameDoctor =
          result.previousRole !== "Doctor" && result.member.role === "Doctor";
        setFeedback(
          result.sessionRefreshFailed
            ? "Vínculo atualizado. Entre novamente para aplicar as permissões na sessão atual."
            : becameDoctor
              ? "Vínculo atualizado. Defina a disponibilidade e os convênios nas abas do perfil."
              : "Vínculo atualizado.",
        );
        setFormRevision((revision) => revision + 1);
        // Como "Editar cadastro" do paciente: salvar volta para a visão geral do perfil.
        setKeepNoticeOnce(true);
        navigate(memberProfilePath(result.member.userClinicId));
      }
      // A etapa "médico" dos primeiros passos depende dos vínculos da clínica, e o resumo
      // (agenda, busca, convênios) traz nome, papel e duração de cada um.
      void queryClient.invalidateQueries({ queryKey: onboardingKey });
      void queryClient.invalidateQueries({ queryKey: clinicMembersSummaryKey });
      await queryClient.invalidateQueries({
        queryKey: clinicMembersKey(clinicId),
      });
    },
  });

  const changeStatus = useMutation({
    mutationFn: async ({
      member,
      status,
    }: {
      member: ClinicMember;
      status: UserClinicStatus;
    }) =>
      request<ClinicMember>(
        `/clinics/${clinicId}/members/${member.userClinicId}/status`,
        {
          method: "PUT",
          body: JSON.stringify({ status, reason: statusReasons[status] }),
        },
      ),
    onSuccess: async (updated) => {
      storeMember(updated);
      setFeedback(
        updated.status === "Active"
          ? "Vínculo reativado."
          : updated.status === "Suspended"
            ? "Vínculo suspenso e sessões invalidadas."
            : "Status do vínculo atualizado.",
      );
      void queryClient.invalidateQueries({ queryKey: onboardingKey });
      await queryClient.invalidateQueries({
        queryKey: clinicMembersKey(clinicId),
      });
    },
  });

  const reissueInvitation = useMutation({
    mutationFn: (member: ClinicMember) =>
      request<ClinicMembershipInvitationSummary>(
        `/clinics/${clinicId}/members/${member.userClinicId}/invitation/reissue`,
        { method: "POST" },
      ),
    onSuccess: async (invitation) => {
      setFeedback(
        invitation?.destinationMasked
          ? `Novo convite enviado para ${invitation.destinationMasked}.`
          : "Novo convite enviado.",
      );
      setCooldown(undefined);
      await queryClient.invalidateQueries({
        queryKey: clinicMembersKey(clinicId),
      });
    },
    onError: (error, member) => {
      if (error instanceof ApiError && error.status === 429) {
        const seconds = error.retryAfterSeconds ?? 30;
        const now = Date.now();
        setCooldownClock(now);
        setCooldown({
          userClinicId: member.userClinicId,
          until: now + seconds * 1000,
        });
      }
    },
  });

  const cancelInvitation = useMutation({
    mutationFn: (member: ClinicMember) =>
      request(
        `/clinics/${clinicId}/members/${member.userClinicId}/invitation`,
        { method: "DELETE" },
      ),
    onSuccess: async () => {
      setCancelCandidate(undefined);
      setFeedback("Convite cancelado.");
      await queryClient.invalidateQueries({
        queryKey: clinicMembersKey(clinicId),
      });
    },
  });

  // Reenviar fica na lista e no perfil; cancelar, só no perfil. As duas ações limpam o
  // retorno uma da outra.
  function startReissue(member: ClinicMember) {
    setFeedback(undefined);
    setCancelCandidate(undefined);
    cancelInvitation.reset();
    reissueInvitation.reset();
    reissueInvitation.mutate(member);
  }

  function askToCancel(member: ClinicMember) {
    setFeedback(undefined);
    reissueInvitation.reset();
    cancelInvitation.reset();
    setCancelCandidate(member.userClinicId);
  }

  /** Cooldown, envio em curso e erro seguro das ações de convite de um vínculo. */
  function invitationActionState(member: ClinicMember) {
    const cooldownSeconds =
      cooldown?.userClinicId === member.userClinicId
        ? Math.max(0, Math.ceil((cooldown.until - cooldownClock) / 1000))
        : 0;
    const reissuing =
      reissueInvitation.isPending &&
      reissueInvitation.variables?.userClinicId === member.userClinicId;
    const reissueError =
      reissueInvitation.isError &&
      reissueInvitation.variables?.userClinicId === member.userClinicId
        ? reissueInvitation.error
        : undefined;
    const cancelError =
      cancelInvitation.isError &&
      cancelInvitation.variables?.userClinicId === member.userClinicId
        ? cancelInvitation.error
        : undefined;
    const error =
      reissueError || cancelError
        ? safeInvitationError(
            reissueError ?? cancelError,
            reissueError ? "reissue" : "cancel",
          )
        : undefined;
    return { cooldownSeconds, reissuing, error };
  }

  const filteredMembers = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase("pt-BR");
    return members.filter((member) => {
      const matchesRole = roleFilter === "All" || member.role === roleFilter;
      const searchable = [memberName(member), member.email, member.phone]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("pt-BR");
      return matchesRole && (!normalized || searchable.includes(normalized));
    });
  }, [members, roleFilter, search]);

  // Link antigo do editor (`?vinculo=<id>`): o perfil agora tem rota própria.
  if (editorParam && editorParam !== NEW_MEMBER) {
    return <Redirect to={memberProfilePath(editorParam)} replace />;
  }

  if (query.isLoading) {
    return (
      <div className={styles.content}>
        <LoadingBlock label="Carregando a equipe…" />
      </div>
    );
  }

  if (query.isError || !clinicId) {
    return (
      <div className={styles.content}>
        <ErrorBlock
          message="Não foi possível carregar a equipe."
          retry={() => void query.refetch()}
        />
      </div>
    );
  }

  // Vínculo que não existe nesta clínica volta à listagem; disponibilidade e convênios
  // de quem não é médico voltam à visão geral.
  if (profileRoute && !profileMember) {
    return <Redirect to={teamPath} replace />;
  }
  if (
    editor?.mode === "edit" &&
    (editor.section === "availability" || editor.section === "plans") &&
    !hasDoctorSections(editor.member)
  ) {
    return <Redirect to={memberProfilePath(editor.member.userClinicId)} replace />;
  }

  const selectedMember = editor?.mode === "edit" ? editor.member : undefined;
  const hasConfirmedContact = Boolean(
    selectedMember?.emailConfirmedAtUtc ||
      selectedMember?.phoneConfirmedAtUtc,
  );
  const canManageInvitations = Boolean(
    session && can(session, "ManageClinicMemberships"),
  );

  const memberForm = editor ? (
    <ClinicMemberForm
      key={
        editor.mode === "edit"
          ? `${editor.member.userClinicId}:${formRevision}`
          : "new-member"
      }
      mode={editor.mode}
      member={selectedMember}
      initialRole={editor.mode === "create" ? initialRole : undefined}
      plans={plansSource}
      timeZone={timeZone}
      photo={selectedMember ? <MemberPhotoField member={selectedMember} /> : undefined}
      avatar={selectedMember ? <MemberSummaryAvatar member={selectedMember} /> : undefined}
      pending={save.isPending}
      serverError={
        save.isError
          ? safeError(
              save.error,
              "Não foi possível salvar o vínculo.",
            )
          : undefined
      }
      onCancel={() => {
        save.reset();
        setFeedback(undefined);
        setPartialWarning(undefined);
        // Cancelar a edição volta para o perfil; cancelar o cadastro, para a lista.
        navigate(selectedMember ? memberProfilePath(selectedMember.userClinicId) : teamPath);
      }}
      onSubmit={(payload, schedulePayload, plansPayload) =>
        save.mutate({ payload, schedule: schedulePayload, plans: plansPayload })
      }
    />
  ) : null;

  // O cadastro ocupa a tela sozinho: sem listagem, resumo nem "Novo integrante".
  if (editor?.mode === "create") {
    return (
      <div className={styles.content}>
        {/* O voltar é um link: passa pelo aviso de alterações não salvas. */}
        <ContextBar
          currentAs="h1"
          back={{ label: "Voltar para a equipe", to: teamPath }}
          crumbs={[{ label: "Equipe", to: teamPath }, { label: "Novo integrante" }]}
        />

        {feedback ? <SuccessNote>{feedback}</SuccessNote> : null}
        {partialWarning ? <InlineError>{partialWarning}</InlineError> : null}

        <section className={styles.editorPanel} aria-label="Cadastro de integrante">
          {memberForm}
        </section>
      </div>
    );
  }

  // Perfil do integrante, como o do paciente: cabeçalho com a identidade, visão geral de
  // leitura e, para médico, as abas Disponibilidade e Convênios, cada uma com o próprio
  // salvar. A edição do vínculo é uma tela à parte, como "Editar cadastro".
  if (editor?.mode === "edit" && selectedMember) {
    const { section } = editor;
    const invitation = selectedMember.invitation;
    const invitationActions = invitationActionState(selectedMember);
    const canActOnInvitation = canManageInvitations && !selectedMember.isOwner;
    // O convite completo (estado, reenviar e cancelar) mora no perfil; a lista só avisa.
    const profileInvitation =
      selectedMember.status === "Pending" ? (
        <>
          <section
            className={styles.invitationPanel}
            aria-labelledby="member-invitation-title"
            data-status={invitation?.status ?? "Missing"}
          >
            <span className={styles.invitationIcon} aria-hidden="true">
              {invitation?.status === "Failed" ? (
                <TriangleAlert />
              ) : invitation?.status === "Accepted" ? (
                <CheckCircle2 />
              ) : invitation?.status === "Cancelled" ? (
                <XCircle />
              ) : (
                <Mail />
              )}
            </span>
            <span className={styles.invitationIdentity}>
              <strong id="member-invitation-title">
                {invitation
                  ? invitationStatusLabels[invitation.status]
                  : "Nenhum convite emitido"}
              </strong>
              {invitation ? (
                <small className={styles.invitationMeta}>
                  <span>{invitation.destinationMasked}</span>
                  <span>Tentativa {invitation.attemptNumber}</span>
                  <span>{invitationTiming(invitation, timeZone)}</span>
                </small>
              ) : null}
              <small>
                O convite acompanha o e-mail deste vínculo: se o e-mail for alterado, o
                convite atual será invalidado. Depois de salvar, use Reenviar convite para
                enviar um novo link.
              </small>
            </span>
            {canActOnInvitation ? (
              <span className={styles.invitationActions}>
                <Button
                  type="button"
                  variant="secondary"
                  className={styles.invitationAction}
                  disabled={invitationActions.cooldownSeconds > 0}
                  loading={invitationActions.reissuing}
                  onClick={() => startReissue(selectedMember)}
                >
                  <RefreshCw aria-hidden="true" />
                  {invitationActions.cooldownSeconds > 0
                    ? `Reenviar em ${invitationActions.cooldownSeconds}s`
                    : "Reenviar convite"}
                </Button>
                {canCancelInvitation(invitation) ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className={styles.invitationAction}
                    onClick={() => askToCancel(selectedMember)}
                  >
                    Cancelar convite
                  </Button>
                ) : null}
              </span>
            ) : null}
            {invitationActions.error ? (
              <p className={styles.invitationError} role="alert">
                {invitationActions.error}
              </p>
            ) : null}
          </section>
          {cancelCandidate === selectedMember.userClinicId ? (
            <section
              className={styles.invitationConfirmation}
              role="alertdialog"
              aria-labelledby="cancel-invitation-title"
            >
              <div>
                <strong id="cancel-invitation-title">
                  Cancelar convite de {memberName(selectedMember)}?
                </strong>
                <p>
                  O link atual deixará de funcionar. O vínculo continuará pendente e
                  poderá receber um novo convite depois.
                </p>
              </div>
              <span className={styles.invitationConfirmationActions}>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={cancelInvitation.isPending}
                  onClick={() => {
                    cancelInvitation.reset();
                    setCancelCandidate(undefined);
                  }}
                >
                  Manter convite
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  loading={cancelInvitation.isPending}
                  onClick={() => cancelInvitation.mutate(selectedMember)}
                >
                  Confirmar cancelamento
                </Button>
              </span>
            </section>
          ) : null}
        </>
      ) : null;
    const lifecycle = (
      <section
        className={styles.lifecycle}
        aria-labelledby="membership-lifecycle-title"
      >
        <div>
          <h3 id="membership-lifecycle-title">Situação do vínculo</h3>
          <p>
            Suspender bloqueia novas sessões neste contexto sem apagar o
            histórico.
          </p>
        </div>
        {selectedMember.isOwner ? (
          <Button type="button" variant="danger" disabled>
            Suspender vínculo
          </Button>
        ) : selectedMember.status === "Active" ? (
          <Button
            type="button"
            variant="danger"
            loading={changeStatus.isPending}
            onClick={() =>
              changeStatus.mutate({
                member: selectedMember,
                status: "Suspended",
              })
            }
          >
            Suspender vínculo
          </Button>
        ) : (
          <Button
            type="button"
            disabled={
              selectedMember.status === "Pending" &&
              !hasConfirmedContact
            }
            loading={changeStatus.isPending}
            onClick={() =>
              changeStatus.mutate({
                member: selectedMember,
                status: "Active",
              })
            }
          >
            {selectedMember.status === "Pending"
              ? "Ativar vínculo"
              : "Reativar vínculo"}
          </Button>
        )}
        {selectedMember.status === "Pending" &&
        !hasConfirmedContact ? (
          <small>Confirme ao menos um contato antes de ativar.</small>
        ) : null}
        {changeStatus.isError ? (
          <div className={styles.lifecycleError}>
            <InlineError>
              {safeError(
                changeStatus.error,
                "Não foi possível alterar o status.",
              )}
            </InlineError>
          </div>
        ) : null}
      </section>
    );
    const notices =
      feedback || partialWarning ? (
        <>
          {feedback ? <SuccessNote>{feedback}</SuccessNote> : null}
          {partialWarning ? <InlineError>{partialWarning}</InlineError> : null}
        </>
      ) : null;

    // Edição do vínculo: tela própria, sem o cartão do perfil, como "Editar cadastro".
    if (section === "membership") {
      const profilePath = memberProfilePath(selectedMember.userClinicId);
      return (
        <div className={styles.content}>
          {/* O voltar é um link: passa pelo aviso de alterações não salvas. */}
          <ContextBar
            currentAs="h1"
            back={{ label: "Voltar para o perfil do integrante", to: profilePath }}
            crumbs={[
              { label: "Equipe", to: teamPath },
              { label: memberName(selectedMember), to: profilePath, truncate: true },
              { label: "Editar vínculo" },
            ]}
          />

          {notices}

          <section className={styles.editorPanel} aria-label="Editor de vínculo">
            {memberForm}
          </section>
        </div>
      );
    }

    return (
      <div className={styles.content}>
        <MemberProfileHeader member={selectedMember} section={section} />

        {notices}

        {section === "availability" ? (
          // A chave remonta os cartões ao trocar de médico: o rascunho de um não vaza para o outro.
          <>
            <DoctorSchedulePanel
              key={selectedMember.userId}
              doctorId={selectedMember.userId}
              title="Disponibilidade de atendimento"
              description={[
                `Semana padrão do médico nesta clínica, no fuso de ${timeZoneLabel(timeZone)}.`,
                schedulingNote(selectedMember, "Os horários"),
              ]
                .filter(Boolean)
                .join(" ")}
              onSaved={(saved) => storeScheduleDuration(selectedMember, saved)}
            />
            <DoctorAbsencesPanel
              key={`absences-${selectedMember.userId}`}
              doctorId={selectedMember.userId}
            />
          </>
        ) : section === "plans" ? (
          <DoctorPlansPanel
            key={selectedMember.userClinicId}
            doctorName={memberName(selectedMember)}
            userClinicId={selectedMember.userClinicId}
            note={schedulingNote(selectedMember, "Os convênios")}
            onSaved={() => setPartialWarning(undefined)}
          />
        ) : (
          <MemberOverview
            key={selectedMember.userClinicId}
            member={selectedMember}
            timeZone={timeZone}
            invitation={profileInvitation}
            lifecycle={lifecycle}
          />
        )}
      </div>
    );
  }

  return (
    <div className={list.page}>
      <ListSearch
        label="Filtrar equipe"
        placeholder="Filtrar por nome ou contato…"
        value={search}
        onChange={setSearch}
      />

      <ContextBar
        currentAs="h1"
        crumbs={[
          { label: session?.clinicName ?? "Clínica atual" },
          { label: "Equipe" },
        ]}
        counter={`${filteredMembers.length} de ${members.length}`}
        action={
          <Button
            type="button"
            shape="pill"
            onClick={() => openEditor(NEW_MEMBER)}
          >
            <Plus size={16} aria-hidden="true" />
            Novo integrante
          </Button>
        }
      >
        <FilterChips<ClinicRole | "All">
          label="Filtrar por papel"
          value={roleFilter}
          onChange={setRoleFilter}
          options={roleFilterOptions}
        />
      </ContextBar>

      {feedback || partialWarning ? (
        <div className={list.notices}>
          {feedback ? <SuccessNote>{feedback}</SuccessNote> : null}
          {partialWarning ? <InlineError>{partialWarning}</InlineError> : null}
        </div>
      ) : null}

      <section className={list.card} aria-label="Lista de equipe">
        <div className={styles.table}>
          <div className={`${list.columns} ${styles.subgrid}`} aria-hidden="true">
            <span>Integrante</span>
            <span>E-mail</span>
            <span>Telefone</span>
            <span>Papel</span>
            <span>Situação</span>
            <span />
            <span />
          </div>

          {filteredMembers.length === 0 ? (
            <div className={`${list.empty} ${styles.fullRow}`}>
              <EmptyState
                icon={UsersRound}
                title="Nenhum vínculo encontrado"
                description="Nenhuma pessoa corresponde à busca e ao papel escolhidos."
                action={
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setSearch("");
                      setRoleFilter("All");
                    }}
                  >
                    Limpar busca e filtro
                  </Button>
                }
              />
            </div>
          ) : (
            <ul className={`${list.rows} ${styles.subgrid} ${styles.memberList}`}>
              {filteredMembers.map((member) => {
                const name = memberName(member);
                const waiting = waitingConfirmation(member, timeZone);
                // Reenviar só enquanto o convite não foi aceito; o resto do convite fica no perfil.
                const canReissue =
                  canManageInvitations &&
                  member.status === "Pending" &&
                  !member.isOwner;
                const { cooldownSeconds, reissuing, error } = canReissue
                  ? invitationActionState(member)
                  : { cooldownSeconds: 0, reissuing: false, error: undefined };
                return (
                  <li
                    key={member.userClinicId}
                    className={`${list.row} ${styles.subgrid} ${styles.memberRow}`}
                    aria-label={name}
                  >
                    <span className={list.identity}>
                      {/* A área de clique do nome cobre a linha: ela abre o perfil, como em
                          Pacientes, sem aninhar o botão de reenviar dentro de outro botão. */}
                      <button
                        type="button"
                        className={`${list.name} ${styles.openMember}`}
                        aria-label={`Abrir perfil de ${name}`}
                        onClick={() => openEditor(member.userClinicId)}
                      >
                        {name}
                      </button>
                      {member.isAdmin ? (
                        <RowMark
                          standalone
                          tone="info"
                          icon={ShieldCheck}
                          label="Administração"
                          detail="Gerencia equipe e configurações; não concede acesso clínico."
                        />
                      ) : null}
                      {member.isOwner ? (
                        <RowMark
                          standalone
                          tone="neutral"
                          icon={KeyRound}
                          label="Proprietária"
                          detail="Conta proprietária da clínica: precisa permanecer ativa e administradora."
                        />
                      ) : null}
                      {waiting ? <WaitingConfirmationIcon {...waiting} /> : null}
                    </span>
                    <span className={list.cell} data-label="E-mail">
                      {member.email}
                    </span>
                    <span className={list.cell} data-label="Telefone">
                      {member.phone}
                    </span>
                    <span className={list.cell} data-label="Papel">
                      {roleLabels[member.role]}
                    </span>
                    <span className={list.cell}>
                      <StatusBadge
                        tone={statusBadges[member.status].tone}
                        icon={statusBadges[member.status].icon}
                      >
                        {statusLabels[member.status]}
                      </StatusBadge>
                    </span>
                    <span className={styles.memberActions}>
                      {canReissue ? (
                        <button
                          type="button"
                          className={styles.rowAction}
                          aria-label={
                            cooldownSeconds > 0
                              ? `Reenviar convite para ${name} em ${cooldownSeconds}s`
                              : `Reenviar convite para ${name}`
                          }
                          aria-busy={reissuing || undefined}
                          disabled={cooldownSeconds > 0 || reissuing}
                          onClick={() => startReissue(member)}
                        >
                          <RefreshCw size={16} aria-hidden="true" />
                          {reissuing
                            ? "Reenviando…"
                            : cooldownSeconds > 0
                              ? `Reenviar em ${cooldownSeconds}s`
                              : "Reenviar convite"}
                        </button>
                      ) : null}
                    </span>
                    <ChevronRight className={list.chevron} size={14} aria-hidden="true" />
                    {error ? (
                      <p className={styles.rowError} role="alert">
                        {error}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
