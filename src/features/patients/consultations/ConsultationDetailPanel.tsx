import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import {
  Activity,
  Ban,
  CircleCheck,
  Eye,
  Hourglass,
  PenLine,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  UserX,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import type {
  ConsultationRecord,
  ConsultationTranscript,
  PatientConsultation,
  TranscriptSpeakerRole,
} from "../../../api/types";
import { useAuth } from "../../../auth/AuthProvider";
import { Button } from "../../../components/Button";
import { ErrorBlock, InlineError, LoadingBlock } from "../../../components/Feedback";
import { StatusBadge } from "../../../components/StatusBadge";
import { appointmentTypeLabels, getInitials } from "../../appointments/appointmentLabels";
import { AppointmentStatusBadge } from "../../appointments/AppointmentStatusBadge";
import { formatDateTimeInZone } from "../../clinic/clinicTimeZone";
import {
  consultationImportantPointsQueryKey,
  getConsultationImportantPoints,
  getConsultationPointCategoryLabel,
} from "../../transcription/importantPoints";
import { groupTranscriptTurns } from "../../transcription/transcriptTurns";
import { ConsultationNotesPanel } from "./ConsultationNotesPanel";
import { consultationKeys, consultationWhenLabel, minutesBetween } from "./consultationQueries";
import styles from "./ConsultationDetailPanel.module.css";

type CalloutTone = "neutral" | "info" | "success" | "warning";

function Callout({
  tone,
  icon: Icon,
  title,
  children,
}: {
  tone: CalloutTone;
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={clsx(styles.callout, styles[tone])}>
      <Icon size={18} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
    </div>
  );
}

function formatTime(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * O que ficou de um atendimento realizado: relato, transcrição, pontos salvos e notas. Cada parte
 * vem da própria rota; a falha de uma não esconde as outras.
 */
function ConsultationRecordSummary({
  consultation,
  patientName,
}: {
  consultation: PatientConsultation;
  patientName: string;
}) {
  const { request } = useAuth();
  const appointmentId = consultation.appointmentId;
  const record = useQuery({
    queryKey: consultationKeys.record(appointmentId),
    queryFn: () => request<ConsultationRecord>(`/consultations/${appointmentId}/record`),
  });
  const transcript = useQuery({
    queryKey: ["transcription", appointmentId],
    queryFn: () => request<ConsultationTranscript>(`/consultations/${appointmentId}/transcription`),
  });
  const points = useQuery({
    queryKey: consultationImportantPointsQueryKey(appointmentId),
    queryFn: () => getConsultationImportantPoints(request, appointmentId),
  });

  const manualText = record.data?.manualText.trim() ?? "";
  const segments = [...(transcript.data?.segments ?? [])].sort(
    (left, right) => left.startTimeMs - right.startTimeMs || left.sequence - right.sequence,
  );
  const savedPoints = (points.data?.points ?? []).filter((point) => point.status === "Saved");
  const loadingRecord = record.isLoading || transcript.isLoading;

  function speakerName(role: TranscriptSpeakerRole) {
    if (role === "Doctor") return consultation.doctorName;
    if (role === "Patient") return patientName;
    return "Voz não identificada";
  }

  return (
    <>
      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h3>Registro</h3>
          {segments.length ? (
            <StatusBadge tone="neutral" icon={Sparkles}>Transcrição por IA</StatusBadge>
          ) : null}
          {manualText ? <StatusBadge tone="neutral" icon={PenLine}>Relato manual</StatusBadge> : null}
        </div>
        {loadingRecord ? (
          <LoadingBlock label="Carregando o registro…" />
        ) : (
          <>
            {record.isError ? (
              <ErrorBlock message="Não foi possível carregar o relato." retry={() => void record.refetch()} />
            ) : null}
            {transcript.isError ? (
              <ErrorBlock message="Não foi possível carregar a transcrição." retry={() => void transcript.refetch()} />
            ) : null}
            {!record.isError && !transcript.isError && !manualText && segments.length === 0 ? (
              <p className={styles.muted}>Nenhum registro foi feito neste atendimento.</p>
            ) : null}
            {manualText ? (
              <>
                {segments.length ? <p className={styles.subTitle}>Relato manual</p> : null}
                <p className={styles.manualText}>{manualText}</p>
              </>
            ) : null}
            {segments.length ? (
              <>
                {manualText ? <p className={styles.subTitle}>Transcrição</p> : null}
                <div className={styles.transcript} role="region" aria-label="Transcrição do atendimento" tabIndex={0}>
                  <ol>
                    {/* Falas seguidas da mesma pessoa viram um bloco, com nome e horário uma vez só. */}
                    {groupTranscriptTurns(segments).map((turn) => {
                      const name = speakerName(turn.role);
                      return (
                        <li key={turn.key} data-role={turn.role.toLowerCase()}>
                          <span className={styles.avatar} aria-hidden="true">
                            {turn.role === "Unknown" ? "?" : getInitials(name.replace(/^Dra?\.\s+/, ""))}
                          </span>
                          <div>
                            <p className={styles.speaker}>
                              <strong>{name}</strong>
                              <time>{formatTime(turn.startTimeMs)}</time>
                            </p>
                            <p>{turn.items.map((segment) => segment.text).join(" ")}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </>
            ) : null}
          </>
        )}
      </div>

      {savedPoints.length ? (
        <div className={styles.section}>
          <div className={styles.sectionHead}>
            <h3>Pontos importantes</h3>
            <span className={styles.count}>{savedPoints.length}</span>
          </div>
          <ul className={styles.points}>
            {savedPoints.map((point) => (
              <li key={point.id}>
                <span>{getConsultationPointCategoryLabel(point.category)}</span>
                {point.displayText}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className={styles.section}>
        {record.isLoading ? null : record.data ? (
          <ConsultationNotesPanel
            appointmentId={appointmentId}
            notes={record.data.notes}
            canAddNotes={record.data.capabilities.canAddNotes}
            completed
            authorLabel={consultation.isOwn ? null : consultation.doctorName}
            order="oldest"
            composer="collapsed"
            headingLevel="h3"
          />
        ) : null}
      </div>
    </>
  );
}

export interface ConsultationDetailPanelProps {
  consultation: PatientConsultation;
  patientName: string;
  timeZone: string;
  starting: boolean;
  startError: string | null;
  onStart(): void;
  onOpen(): void;
  onAgenda(): void;
}

export function ConsultationDetailPanel({
  consultation,
  patientName,
  timeZone,
  starting,
  startError,
  onStart,
  onOpen,
  onAgenda,
}: ConsultationDetailPanelProps) {
  const own = consultation.isOwn;
  const planned = minutesBetween(consultation.startUtc, consultation.endUtc);
  const actual = minutesBetween(consultation.actualStartUtc, consultation.actualEndUtc);
  const time = (value: string | null) => formatDateTimeInZone(value, timeZone, { timeStyle: "short" });

  let callout: ReactNode = null;
  let actions: ReactNode = null;
  switch (consultation.status) {
    case "Confirmed":
      callout = (
        <Callout tone="success" icon={CircleCheck} title="Pronta para atender">
          O paciente confirmou a consulta e autorizou o acesso aos dados.
        </Callout>
      );
      actions = own ? (
        <div className={styles.actions}>
          <Button type="button" loading={starting} loadingLabel="Iniciando…" onClick={onStart}>
            <Stethoscope size={17} aria-hidden="true" />
            Iniciar atendimento
          </Button>
          <Button type="button" variant="secondary" onClick={onAgenda}>Ver na agenda</Button>
          <p className={styles.actionsHint}>
            O horário de início fica registrado. No atendimento você escolhe entre transcrição por IA
            e relato manual, e escreve notas públicas ou privadas.
          </p>
        </div>
      ) : null;
      break;
    case "InProgress":
      callout = (
        <Callout tone="info" icon={Activity} title="Atendimento em andamento">
          {consultation.actualStartUtc ? `Iniciado às ${time(consultation.actualStartUtc)}. ` : ""}
          Ele só termina quando você finalizar.
        </Callout>
      );
      actions = own ? (
        <div className={styles.actions}>
          <Button type="button" onClick={onOpen}>
            <Stethoscope size={17} aria-hidden="true" />
            Continuar atendimento
          </Button>
        </div>
      ) : null;
      break;
    case "AwaitingPatientAction":
      callout = (
        <Callout tone="warning" icon={Hourglass} title="Ainda não dá para iniciar">
          O paciente precisa confirmar a consulta e autorizar o acesso aos dados antes do atendimento.
        </Callout>
      );
      actions = own ? (
        <div className={styles.actions}>
          <Button type="button" variant="secondary" onClick={onAgenda}>Ver na agenda</Button>
        </div>
      ) : null;
      break;
    case "AccessRequired":
      callout = (
        <Callout tone="warning" icon={ShieldAlert} title="Acesso aos dados necessário">
          O paciente precisa autorizar de novo o acesso aos dados antes do atendimento.
        </Callout>
      );
      actions = own ? (
        <div className={styles.actions}>
          <Button type="button" variant="secondary" onClick={onAgenda}>Ver na agenda</Button>
        </div>
      ) : null;
      break;
    case "Cancelled":
      callout = (
        <Callout tone="neutral" icon={Ban} title="Consulta cancelada">
          Nada foi registrado nesta consulta.
        </Callout>
      );
      break;
    case "NoShow":
      callout = (
        <Callout tone="neutral" icon={UserX} title="O paciente não compareceu">
          Nada foi registrado nesta consulta.
        </Callout>
      );
      break;
    case "Completed":
      callout = own ? null : (
        <Callout tone="info" icon={Eye} title={`Atendimento de ${consultation.doctorName}`}>
          Você vê o registro e as notas públicas. As notas privadas ficam só com quem as escreveu.
        </Callout>
      );
      actions = own ? (
        <div className={styles.actions}>
          <Button type="button" variant="secondary" onClick={onOpen}>Abrir atendimento</Button>
        </div>
      ) : null;
      break;
  }

  return (
    <section className={styles.panel} aria-labelledby="consultation-detail-title">
      <header className={styles.header}>
        <div>
          <h2 id="consultation-detail-title">{consultationWhenLabel(consultation.startUtc, timeZone)}</h2>
          <p>
            {appointmentTypeLabels[consultation.type]}
            {planned !== null ? ` · ${planned} min` : ""}
          </p>
        </div>
        <AppointmentStatusBadge status={consultation.status} />
      </header>

      {callout}
      {actions}
      {startError ? <InlineError>{startError}</InlineError> : null}

      <dl className={styles.facts}>
        <div>
          <dt>Médico</dt>
          <dd>{consultation.doctorName}</dd>
        </div>
        <div>
          <dt>Convênio</dt>
          <dd>{consultation.healthcarePlanName ?? "Particular"}</dd>
        </div>
        {consultation.status === "Confirmed" ? (
          <div>
            <dt>Chegada</dt>
            <dd>{consultation.checkInAtUtc ? `Chegou às ${time(consultation.checkInAtUtc)}` : "Ainda não chegou"}</dd>
          </div>
        ) : null}
        {consultation.actualStartUtc ? (
          <div>
            <dt>{consultation.actualEndUtc ? "Início e término" : "Início efetivo"}</dt>
            <dd>
              {time(consultation.actualStartUtc)}
              {consultation.actualEndUtc ? ` – ${time(consultation.actualEndUtc)}` : ""}
            </dd>
          </div>
        ) : null}
        {actual !== null ? (
          <div>
            <dt>Duração efetiva</dt>
            <dd>{actual} min</dd>
          </div>
        ) : null}
        {consultation.schedulingNotes ? (
          <div className={styles.wide}>
            <dt>Observação do agendamento</dt>
            <dd>{consultation.schedulingNotes}</dd>
          </div>
        ) : null}
      </dl>

      {consultation.status === "Completed" ? (
        <ConsultationRecordSummary consultation={consultation} patientName={patientName} />
      ) : null}
    </section>
  );
}
