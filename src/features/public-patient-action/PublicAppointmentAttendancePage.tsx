import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Building2,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  MapPin,
  Stethoscope,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { ApiError, apiRequest } from "../../api/client";
import type { AppointmentAttendancePublicView } from "../../api/types";
import { Button } from "../../components/Button";
import { InlineError } from "../../components/Feedback";
import { PublicLayout } from "../../components/PublicLayout";
import styles from "./PublicPatientActionPage.module.css";

const privacyNote =
  "ClinicFlow protege este link e não exibe seus dados pessoais nesta página.";

/** Âncora do link "Liberar este horário" dos e-mails de lembrete. */
const declineHash = "#recusar";

function publicPath(reference: string) {
  return `/public/appointment-attendance/${encodeURIComponent(reference)}`;
}

function appointmentDate(view: AppointmentAttendancePublicView) {
  const date = new Date(view.scheduledStartUtc);
  if (Number.isNaN(date.getTime())) return null;
  const options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  };
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      ...options,
      timeZone: view.timeZoneId,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("pt-BR", options).format(date);
  }
}

function mutationError(error: unknown) {
  if (error instanceof ApiError && error.status === 409) {
    return "Esta consulta não aceita mais essa resposta. Fale com a clínica.";
  }
  if (error instanceof ApiError && error.status === 404) {
    return "Este link não está mais disponível. Fale com a clínica.";
  }
  return "Não foi possível registrar sua resposta agora. Tente novamente.";
}

/**
 * Página aberta pelo link dos lembretes de consulta (24 horas e 2 horas antes). Sem login: o
 * paciente vê a consulta, confirma a presença ou avisa que não vai, o que cancela a consulta
 * e libera o horário.
 */
export function PublicAppointmentAttendancePage({ reference }: { reference: string }) {
  const [confirmingDecline, setConfirmingDecline] = useState(
    () => window.location.hash === declineHash,
  );
  const appointment = useQuery({
    queryKey: ["public-appointment-attendance", reference],
    queryFn: () =>
      apiRequest<AppointmentAttendancePublicView>(publicPath(reference)),
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: (operation: "confirm" | "decline") =>
      apiRequest<{ status: "confirmed" | "declined" }>(
        `${publicPath(reference)}/${operation}`,
        { method: "POST" },
      ),
    onSettled: async () => {
      setConfirmingDecline(false);
      await appointment.refetch();
    },
  });

  if (appointment.isLoading) {
    return (
      <PublicLayout note={privacyNote}>
        <section className={styles.stateCard} role="status">
          <span className={styles.stateIcon} aria-hidden="true">
            <CalendarClock />
          </span>
          <h1>Abrindo sua consulta…</h1>
          <p>Isso leva apenas alguns instantes.</p>
        </section>
      </PublicLayout>
    );
  }

  if (appointment.isError || !appointment.data) {
    return (
      <PublicLayout note={privacyNote}>
        <section
          className={styles.stateCard}
          role="alert"
          aria-label="Link indisponível"
        >
          <span className={styles.stateIcon} data-tone="attention" aria-hidden="true">
            <TriangleAlert />
          </span>
          <h1>Link indisponível</h1>
          <p>
            Este link não vale mais. Se a consulta foi remarcada, use o e-mail
            mais recente; em caso de dúvida, fale com a clínica.
          </p>
        </section>
      </PublicLayout>
    );
  }

  const view = appointment.data;
  const teleconsultation = view.type === "Teleconsultation";
  const place = teleconsultation
    ? "Atendimento por teleconsulta"
    : view.clinicAddress?.trim() || null;
  const answering = view.state === "AwaitingResponse";

  return (
    <PublicLayout note={privacyNote}>
      <article className={styles.card}>
        <header className={styles.hero}>
          <span className={styles.heroIcon} aria-hidden="true">
            <CalendarCheck2 />
          </span>
          <div>
            <p className={styles.eyebrow}>Lembrete de consulta</p>
            <h1>{answering && view.canConfirm ? "Você vem à consulta?" : "Sua consulta"}</h1>
            <p>
              {answering && view.canConfirm
                ? "Confirme sua presença ou, se não puder comparecer, avise para que o horário seja liberado para outra pessoa."
                : "Confira os dados da consulta abaixo."}
            </p>
          </div>
        </header>

        <section className={styles.details} aria-labelledby="appointment-details-title">
          <h2 id="appointment-details-title">Dados da consulta</h2>
          <dl className={styles.detailList}>
            <Detail
              icon={<CalendarClock />}
              label="Data e horário"
              value={appointmentDate(view) ?? "Consulte a clínica"}
            />
            <Detail
              icon={<Stethoscope />}
              label="Médico"
              value={
                view.doctorSpecialty?.trim()
                  ? `${view.doctorName} · ${view.doctorSpecialty.trim()}`
                  : view.doctorName
              }
            />
            <Detail icon={<Building2 />} label="Clínica" value={view.clinicName} />
            {place ? <Detail icon={<MapPin />} label="Local" value={place} /> : null}
          </dl>
        </section>

        {view.state === "Confirmed" ? (
          <Result
            label="Presença confirmada"
            title="Presença confirmada"
            message="A clínica já sabe que você vem. Até lá!"
          />
        ) : view.state === "Cancelled" ? (
          <Result
            label="Consulta cancelada"
            title="Consulta cancelada"
            message="O horário foi liberado. Para marcar outro horário, fale com a clínica."
            tone="attention"
          />
        ) : view.state === "Closed" ? (
          <Result
            label="Link encerrado"
            title="Este link não aceita mais respostas"
            message="O horário da consulta já chegou. Em caso de dúvida, fale com a clínica."
            tone="attention"
          />
        ) : !view.canConfirm ? (
          <p className={styles.hint}>
            Para confirmar esta consulta, use o link do e-mail de confirmação
            enviado pela clínica. Se não puder comparecer, avise abaixo.
          </p>
        ) : null}

        {confirmingDecline && view.canDecline ? (
          <div
            className={styles.declineConfirmation}
            role="group"
            aria-label="Confirmar cancelamento"
          >
            <p>
              Ao avisar que não vai, a consulta é cancelada e o horário fica livre
              para outra pessoa. Deseja continuar?
            </p>
            <div className={styles.actions}>
              <Button
                type="button"
                variant="danger"
                loading={mutation.isPending}
                onClick={() => mutation.mutate("decline")}
              >
                Cancelar consulta
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={mutation.isPending}
                onClick={() => setConfirmingDecline(false)}
              >
                Voltar
              </Button>
            </div>
          </div>
        ) : view.canConfirm || view.canDecline ? (
          <div className={styles.actions}>
            {view.canConfirm ? (
              <Button
                type="button"
                loading={mutation.isPending}
                onClick={() => mutation.mutate("confirm")}
              >
                Confirmar presença
              </Button>
            ) : null}
            {view.canDecline ? (
              <Button
                type="button"
                variant="ghost"
                disabled={mutation.isPending}
                onClick={() => setConfirmingDecline(true)}
              >
                {view.state === "Confirmed"
                  ? "Não poderei mais comparecer"
                  : "Não poderei comparecer"}
              </Button>
            ) : null}
          </div>
        ) : null}

        {mutation.isError ? (
          <div className={styles.error}>
            <InlineError>{mutationError(mutation.error)}</InlineError>
          </div>
        ) : null}
      </article>
    </PublicLayout>
  );
}

function Detail({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div>
      <span className={styles.detailIcon} aria-hidden="true">{icon}</span>
      <div>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    </div>
  );
}

function Result({
  label,
  title,
  message,
  tone = "success",
}: {
  label: string;
  title: string;
  message: string;
  tone?: "success" | "attention";
}) {
  return (
    <section
      className={styles.result}
      data-tone={tone}
      role="status"
      aria-label={label}
    >
      {tone === "success" ? (
        <CheckCircle2 aria-hidden="true" />
      ) : (
        <TriangleAlert aria-hidden="true" />
      )}
      <div>
        <h2>{title}</h2>
        <p>{message}</p>
      </div>
    </section>
  );
}
