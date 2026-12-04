import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import type { ReactNode } from "react";
import type {
  ClinicMember,
  DoctorSchedule,
  HealthcarePlan,
  UserClinicHealthcarePlans,
} from "../../api/types";
import { Link } from "../../app/navigation";
import { useAuth } from "../../auth/AuthProvider";
import { roleLabels } from "../../auth/roles";
import { ErrorBlock, LoadingBlock } from "../../components/Feedback";
import overview from "../../components/RecordOverview.module.css";
import { getDateOnlyInTimeZone } from "../appointments/calendarAvailability";
import { summarizeUpcomingBlocks } from "../appointments/upcomingBlocksModel";
import {
  doctorHealthcarePlansKey,
  healthcarePlanCatalogKey,
} from "../clinic/healthcarePlanQueries";
import { hasDoctorSections, memberProfilePath } from "./memberProfilePaths";
import { parsePracticeAreas } from "./practiceAreas";
import { summarizeWeek } from "./weekSummary";
import { statusLabels } from "./teamLabels";
import styles from "./MemberOverview.module.css";

const missing = "—";

function DataRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function AvailabilityCard({ member, timeZone }: { member: ClinicMember; timeZone: string }) {
  const { request } = useAuth();
  // Mesma chave da aba Disponibilidade e da Agenda: o que for salvo lá aparece aqui.
  const schedule = useQuery({
    queryKey: ["doctor-schedule", member.userId],
    queryFn: () => request<DoctorSchedule>(`/doctors/${member.userId}/schedule`),
  });
  const today = getDateOnlyInTimeZone(timeZone, new Date()) ?? format(new Date(), "yyyy-MM-dd");
  const week = schedule.data ? summarizeWeek(schedule.data) : [];
  const nextAbsence = schedule.data
    ? summarizeUpcomingBlocks(schedule.data.blocks, today)[0]
    : undefined;

  return (
    <section className={overview.card} aria-labelledby="member-availability-title">
      <div className={overview.cardHeader}>
        <h2 id="member-availability-title">Disponibilidade</h2>
        <Link to={memberProfilePath(member.userClinicId, "availability")}>
          Ver disponibilidade
        </Link>
      </div>
      {schedule.isLoading ? (
        <LoadingBlock label="Carregando a disponibilidade…" />
      ) : schedule.isError || !schedule.data ? (
        <ErrorBlock
          message="Não foi possível carregar a disponibilidade."
          retry={() => void schedule.refetch()}
        />
      ) : (
        <dl className={overview.data}>
          {week.length === 0 ? (
            <DataRow label="Semana padrão">Nenhum horário definido</DataRow>
          ) : (
            week.map((row) => (
              <DataRow key={row.label} label={row.label}>
                {row.hours}
              </DataRow>
            ))
          )}
          <DataRow label="Próxima ausência">
            {nextAbsence ? nextAbsence.label : "Nenhuma registrada"}
          </DataRow>
        </dl>
      )}
    </section>
  );
}

function PlansCard({ member }: { member: ClinicMember }) {
  const { request } = useAuth();
  // Mesmas chaves da aba Convênios e de Configuração › Convênios.
  const catalog = useQuery({
    queryKey: healthcarePlanCatalogKey,
    queryFn: () => request<HealthcarePlan[]>("/healthcare-plans"),
  });
  const plans = useQuery({
    queryKey: doctorHealthcarePlansKey(member.userClinicId),
    queryFn: () =>
      request<UserClinicHealthcarePlans>(
        `/clinics/${member.clinicId}/members/${member.userClinicId}/healthcare-plans`,
      ),
  });
  const names =
    catalog.data && plans.data
      ? plans.data.healthcarePlanIds
          .map((id) => catalog.data.find((plan) => plan.id === id)?.name)
          .filter((name): name is string => Boolean(name))
          .sort((left, right) => left.localeCompare(right, "pt-BR"))
      : [];

  return (
    <section className={overview.card} aria-labelledby="member-plans-title">
      <div className={overview.cardHeader}>
        <h2 id="member-plans-title">Convênios aceitos</h2>
        <Link to={memberProfilePath(member.userClinicId, "plans")}>Ver convênios</Link>
      </div>
      {catalog.isLoading || plans.isLoading ? (
        <LoadingBlock label="Carregando os convênios…" />
      ) : !catalog.data || !plans.data ? (
        <ErrorBlock
          message="Não foi possível carregar os convênios."
          retry={() => {
            void catalog.refetch();
            void plans.refetch();
          }}
        />
      ) : (
        <>
          {names.length === 0 ? (
            <p className={overview.note}>Atende apenas consulta particular nesta clínica.</p>
          ) : (
            <ul className={styles.chips} aria-label="Convênios aceitos">
              {names.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          )}
          {plans.data.mode === "ClinicDefault" ? (
            <p className={overview.note}>Segue o padrão da clínica.</p>
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * Visão geral do perfil de um integrante, no molde da visão geral do paciente: os dados do
 * vínculo numa coluna estreita e, à direita, o que pertence ao vínculo de médico. É só leitura;
 * a edição fica em "Editar vínculo" e nas abas Disponibilidade e Convênios.
 */
export function MemberOverview({
  member,
  timeZone,
  invitation,
  lifecycle,
}: {
  member: ClinicMember;
  timeZone: string;
  /** Quadro do convite do vínculo pendente (estado, reenviar e cancelar). */
  invitation?: ReactNode;
  /** Cartão "Situação do vínculo", com suspender, ativar ou reativar. */
  lifecycle: ReactNode;
}) {
  const profile = member.doctorProfile;
  const registration = [
    [profile?.professionalAuthority, profile?.professionalRegistrationNumber]
      .filter(Boolean)
      .join(" "),
    profile?.professionalRegistrationRegion,
  ]
    .filter(Boolean)
    .join(" · ");
  const practiceAreas = parsePracticeAreas(profile?.practiceAreas ?? "");

  return (
    <div className={overview.workspace}>
      <aside className={overview.contextColumn} aria-label="Contexto do integrante">
        <section className={overview.panel} aria-labelledby="member-clinic-data-title">
          <h2 id="member-clinic-data-title">Dados nesta clínica</h2>
          <dl className={overview.data}>
            <DataRow label="E-mail">{member.email || missing}</DataRow>
            <DataRow label="Telefone">{member.phone || missing}</DataRow>
            <DataRow label="Papel">{roleLabels[member.role]}</DataRow>
            <DataRow label="Administração">{member.isAdmin ? "Sim" : "Não"}</DataRow>
            <DataRow label="Situação">{statusLabels[member.status]}</DataRow>
          </dl>
        </section>
      </aside>

      <div className={overview.mainColumn}>
        {invitation}

        {hasDoctorSections(member) ? (
          <>
            <section className={overview.card} aria-labelledby="member-doctor-profile-title">
              <h2 id="member-doctor-profile-title">Perfil médico nesta clínica</h2>
              <dl className={overview.data}>
                <DataRow label="Registro">{registration || missing}</DataRow>
                <DataRow label="Especialidade">{profile?.specialty || missing}</DataRow>
                <DataRow label="RQE">{profile?.rqe || missing}</DataRow>
                <DataRow label="Áreas de atuação">
                  {practiceAreas.length > 0 ? practiceAreas.join(", ") : missing}
                </DataRow>
                <DataRow label="Duração padrão da consulta">
                  {profile?.defaultAppointmentDurationMinutes
                    ? `${profile.defaultAppointmentDurationMinutes} min`
                    : missing}
                </DataRow>
              </dl>
            </section>

            <div className={overview.pair}>
              <AvailabilityCard member={member} timeZone={timeZone} />
              <PlansCard member={member} />
            </div>
          </>
        ) : null}

        {lifecycle}
      </div>
    </div>
  );
}
