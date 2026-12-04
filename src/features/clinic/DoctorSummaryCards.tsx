import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import type { ReactNode } from "react";
import type {
  DoctorSchedule,
  HealthcarePlan,
  UserClinicHealthcarePlans,
} from "../../api/types";
import { Link } from "../../app/navigation";
import { useAuth } from "../../auth/AuthProvider";
import { ErrorBlock, LoadingBlock } from "../../components/Feedback";
import overview from "../../components/RecordOverview.module.css";
import { getDateOnlyInTimeZone } from "../appointments/calendarAvailability";
import { summarizeUpcomingBlocks } from "../appointments/upcomingBlocksModel";
import {
  doctorHealthcarePlansKey,
  healthcarePlanCatalogKey,
} from "./healthcarePlanQueries";
import { summarizeWeek } from "./weekSummary";
import styles from "./DoctorSummaryCards.module.css";

/** Linha de um `dl` da visão geral: rótulo à esquerda, valor à direita. */
export function DataRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * Resumo de leitura da disponibilidade de um médico na visão geral do perfil (Equipe e Meu
 * perfil): a semana padrão em linhas e a próxima ausência. A edição fica na aba
 * Disponibilidade, para onde o atalho leva.
 */
export function DoctorAvailabilitySummary({
  doctorUserId,
  timeZone,
  to,
}: {
  doctorUserId: string;
  timeZone: string;
  /** Caminho da aba Disponibilidade. */
  to: string;
}) {
  const { request } = useAuth();
  // Mesma chave da aba Disponibilidade e da Agenda: o que for salvo lá aparece aqui.
  const schedule = useQuery({
    queryKey: ["doctor-schedule", doctorUserId],
    queryFn: () => request<DoctorSchedule>(`/doctors/${doctorUserId}/schedule`),
  });
  const today = getDateOnlyInTimeZone(timeZone, new Date()) ?? format(new Date(), "yyyy-MM-dd");
  const week = schedule.data ? summarizeWeek(schedule.data) : [];
  const nextAbsence = schedule.data
    ? summarizeUpcomingBlocks(schedule.data.blocks, today)[0]
    : undefined;

  return (
    <section className={overview.card} aria-labelledby="doctor-availability-summary-title">
      <div className={overview.cardHeader}>
        <h2 id="doctor-availability-summary-title">Disponibilidade</h2>
        <Link to={to}>Ver disponibilidade</Link>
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

/**
 * Resumo de leitura dos convênios que um médico atende na clínica: a lista efetiva (o padrão
 * da clínica ou a própria). A edição fica na aba Convênios, para onde o atalho leva.
 */
export function DoctorPlansSummary({
  clinicId,
  userClinicId,
  to,
}: {
  clinicId: string;
  userClinicId: string;
  /** Caminho da aba Convênios. */
  to: string;
}) {
  const { request } = useAuth();
  const enabled = Boolean(clinicId && userClinicId);
  // Mesmas chaves da aba Convênios e de Configuração › Convênios.
  const catalog = useQuery({
    queryKey: healthcarePlanCatalogKey,
    enabled,
    queryFn: () => request<HealthcarePlan[]>("/healthcare-plans"),
  });
  const plans = useQuery({
    queryKey: doctorHealthcarePlansKey(userClinicId),
    enabled,
    queryFn: () =>
      request<UserClinicHealthcarePlans>(
        `/clinics/${clinicId}/members/${userClinicId}/healthcare-plans`,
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
    <section className={overview.card} aria-labelledby="doctor-plans-summary-title">
      <div className={overview.cardHeader}>
        <h2 id="doctor-plans-summary-title">Convênios aceitos</h2>
        <Link to={to}>Ver convênios</Link>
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
