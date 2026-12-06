import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import {
  Activity,
  Ban,
  CircleCheck,
  Eye,
  Hourglass,
  ShieldAlert,
  Stethoscope,
  UserX,
  type LucideIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import type {
  ConsultationRecord,
  ConsultationTranscript,
  PatientConsultation,
  TranscriptSpeakerRole,
} from "../../../api/types";
import { useAuth } from "../../../auth/AuthProvider";
import { Button } from "../../../components/Button";
import { ErrorBlock, InlineError, LoadingBlock } from "../../../components/Feedback";
import { appointmentTypeLabels, getInitials } from "../../appointments/appointmentLabels";
import { AppointmentStatusBadge } from "../../appointments/AppointmentStatusBadge";
import { formatDateTimeInZone } from "../../clinic/clinicTimeZone";
import {
  consultationImportantPointsQueryKey,
  getConsultationImportantPoints,
} from "../../transcription/importantPoints";
import { groupTranscriptTurns } from "../../transcription/transcriptTurns";
import { ConsultationNotesPanel } from "./ConsultationNotesPanel";
import { ConsultationPointsList } from "./ConsultationPointsList";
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

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

type RecordTab = "summary" | "manual" | "transcript" | "notes";

/**
 * O que ficou de um atendimento realizado, em abas: o resumo responde "o que aconteceu" de uma
 * vez, e evolução, transcrição e notas ficam a um clique, cada uma com a altura que precisar. Cada
 * parte vem da própria rota; a falha de uma não esconde as outras.
 */
function ConsultationRecordTabs({
  consultation,
  patientName,
}: {
  consultation: PatientConsultation;
  patientName: string;
}) {
  const { request } = useAuth();
  const appointmentId = consultation.appointmentId;
  const [requestedTab, setRequestedTab] = useState<RecordTab>("summary");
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
  const turns = groupTranscriptTurns(segments);
  const savedPoints = (points.data?.points ?? []).filter((point) => point.status === "Saved");
  const notes = record.data?.notes ?? [];

  // Enquanto o conteúdo carrega, as abas saem do resumo que veio com a lista; depois, do que chegou.
  const hasManual = record.data ? manualText !== "" : Boolean(consultation.hasManualRecord);
  const hasTranscript = transcript.data ? segments.length > 0 : Boolean(consultation.hasTranscript);
  const notesCount = record.data ? notes.length : consultation.notesCount;

  const tabs: Array<{ key: RecordTab; label: string; count?: number }> = [
    { key: "summary", label: "Resumo" },
    ...(hasManual ? [{ key: "manual" as const, label: "Evolução" }] : []),
    ...(hasTranscript ? [{ key: "transcript" as const, label: "Transcrição" }] : []),
    { key: "notes", label: "Notas", count: notesCount },
  ];
  const activeTab = tabs.some((tab) => tab.key === requestedTab) ? requestedTab : "summary";

  function speakerName(role: TranscriptSpeakerRole) {
    if (role === "Doctor") return consultation.doctorName;
    if (role === "Patient") return patientName;
    return "Voz não identificada";
  }

  const recordError = record.isError ? (
    <ErrorBlock message="Não foi possível carregar a evolução e as notas." retry={() => void record.refetch()} />
  ) : null;
  const transcriptError = transcript.isError ? (
    <ErrorBlock message="Não foi possível carregar a transcrição." retry={() => void transcript.refetch()} />
  ) : null;

  let panel: ReactNode;
  if (activeTab === "summary") {
    const excerpt = manualText.split("\n").find((line) => line.trim() !== "")?.trim() ?? "";
    const lastPublicNote = notes
      .filter((note) => note.visibility === "Public")
      .sort((left, right) => new Date(left.createdAtUtc).getTime() - new Date(right.createdAtUtc).getTime())
      .at(-1);
    const loadingRecord = record.isLoading || transcript.isLoading;
    panel = (
      <div className={styles.summary}>
        <div className={styles.block}>
          <h3>Pontos importantes</h3>
          {points.isLoading ? (
            <LoadingBlock label="Carregando os pontos importantes…" />
          ) : points.isError ? (
            <ErrorBlock
              message="Não foi possível carregar os pontos importantes."
              retry={() => void points.refetch()}
            />
          ) : savedPoints.length ? (
            <ConsultationPointsList points={savedPoints} />
          ) : (
            <p className={styles.muted}>Nenhum ponto importante foi salvo neste atendimento.</p>
          )}
        </div>

        <div className={styles.block}>
          {loadingRecord ? (
            <LoadingBlock label="Carregando o registro…" />
          ) : (
            <>
              {recordError}
              {transcriptError}
              {manualText ? (
                <>
                  <h3>Evolução</h3>
                  <p className={styles.excerpt}>{excerpt}</p>
                  {excerpt !== manualText ? (
                    <button type="button" className={styles.textLink} onClick={() => setRequestedTab("manual")}>
                      Ler evolução completa
                    </button>
                  ) : null}
                </>
              ) : turns.length ? (
                <>
                  <h3>Registro</h3>
                  <p className={styles.excerpt}>
                    {plural(turns.length, "fala transcrita", "falas transcritas")} por IA.
                  </p>
                  <button type="button" className={styles.textLink} onClick={() => setRequestedTab("transcript")}>
                    Ler a transcrição
                  </button>
                </>
              ) : !record.isError && !transcript.isError ? (
                <>
                  <h3>Registro</h3>
                  <p className={styles.muted}>Nenhum registro foi feito neste atendimento.</p>
                </>
              ) : null}
              {lastPublicNote ? (
                <div className={styles.lastNote}>
                  <h3>Última nota pública</h3>
                  <p className={styles.excerpt}>{lastPublicNote.text}</p>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    );
  } else if (activeTab === "manual") {
    panel = record.isLoading ? (
      <LoadingBlock label="Carregando a evolução…" />
    ) : (
      recordError ?? <p className={styles.manualText}>{manualText}</p>
    );
  } else if (activeTab === "transcript") {
    panel = transcript.isLoading ? (
      <LoadingBlock label="Carregando a transcrição…" />
    ) : (
      transcriptError ?? (
        <div className={styles.transcript} role="region" aria-label="Transcrição do atendimento">
          <ol>
            {/* Falas seguidas da mesma pessoa viram um bloco, com nome e horário uma vez só. */}
            {turns.map((turn) => {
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
      )
    );
  } else {
    panel = record.isLoading ? (
      <LoadingBlock label="Carregando as notas…" />
    ) : record.data ? (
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
    ) : (
      recordError
    );
  }

  return (
    <>
      <div className={styles.tabs} role="tablist" aria-label="Partes do registro">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`consultation-tab-${tab.key}`}
            aria-selected={tab.key === activeTab}
            aria-controls={tab.key === activeTab ? "consultation-tab-panel" : undefined}
            className={styles.tab}
            onClick={() => setRequestedTab(tab.key)}
          >
            {tab.label}
            {typeof tab.count === "number" ? <span className={styles.count}>{tab.count}</span> : null}
          </button>
        ))}
      </div>
      <div
        className={styles.tabPanel}
        role="tabpanel"
        id="consultation-tab-panel"
        aria-labelledby={`consultation-tab-${activeTab}`}
      >
        {panel}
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
  const completed = consultation.status === "Completed";
  const planned = minutesBetween(consultation.startUtc, consultation.endUtc);
  const actual = minutesBetween(consultation.actualStartUtc, consultation.actualEndUtc);
  const time = (value: string | null) => formatDateTimeInZone(value, timeZone, { timeStyle: "short" });

  // A ação principal fica no cabeçalho, ao lado do estado: é o motivo de abrir a consulta de hoje.
  let callout: ReactNode = null;
  let primary: ReactNode = null;
  let canSeeAgenda = false;
  switch (consultation.status) {
    case "Confirmed":
      callout = (
        <Callout tone="success" icon={CircleCheck} title="Pronta para atender">
          O paciente confirmou a consulta e autorizou o acesso aos dados.
        </Callout>
      );
      primary = own ? (
        <Button type="button" loading={starting} loadingLabel="Iniciando…" onClick={onStart}>
          <Stethoscope size={17} aria-hidden="true" />
          Iniciar atendimento
        </Button>
      ) : null;
      canSeeAgenda = own;
      break;
    case "InProgress":
      callout = (
        <Callout tone="info" icon={Activity} title="Atendimento em andamento">
          {consultation.actualStartUtc ? `Iniciado às ${time(consultation.actualStartUtc)}. ` : ""}
          Ele só termina quando você finalizar.
        </Callout>
      );
      primary = own ? (
        <Button type="button" onClick={onOpen}>
          <Stethoscope size={17} aria-hidden="true" />
          Continuar atendimento
        </Button>
      ) : null;
      break;
    case "AwaitingPatientAction":
      callout = (
        <Callout tone="warning" icon={Hourglass} title="Ainda não dá para iniciar">
          O paciente precisa confirmar a consulta e autorizar o acesso aos dados antes do atendimento.
        </Callout>
      );
      canSeeAgenda = own;
      break;
    case "AccessRequired":
      callout = (
        <Callout tone="warning" icon={ShieldAlert} title="Acesso aos dados necessário">
          O paciente precisa autorizar de novo o acesso aos dados antes do atendimento.
        </Callout>
      );
      canSeeAgenda = own;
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
      primary = own ? (
        <Button type="button" variant="secondary" onClick={onOpen}>Abrir atendimento</Button>
      ) : null;
      break;
  }

  const registry = consultation.hasTranscript
    ? consultation.hasManualRecord ? "Transcrição por IA e evolução manual" : "Transcrição por IA"
    : consultation.hasManualRecord ? "Evolução manual" : "Sem transcrição nem evolução";

  // Médico e convênio já estão no cabeçalho; aqui fica só o que muda de um estado para outro.
  const facts: Array<{ label: string; value: string; wide?: boolean }> = [];
  if (consultation.status === "Confirmed") {
    facts.push({
      label: "Chegada",
      value: consultation.checkInAtUtc ? `Chegou às ${time(consultation.checkInAtUtc)}` : "Ainda não chegou",
    });
  }
  if (consultation.actualStartUtc) {
    facts.push({
      label: consultation.actualEndUtc ? "Início e término" : "Início efetivo",
      value: `${time(consultation.actualStartUtc)}${consultation.actualEndUtc ? ` – ${time(consultation.actualEndUtc)}` : ""}`,
    });
  }
  if (actual !== null) facts.push({ label: "Duração efetiva", value: `${actual} min` });
  if (completed) {
    facts.push({ label: "Registro", value: registry });
  }
  if (consultation.schedulingNotes) {
    facts.push({ label: "Observação do agendamento", value: consultation.schedulingNotes, wide: true });
  }

  return (
    <section className={styles.panel} aria-labelledby="consultation-detail-title">
      <header className={styles.header}>
        <div className={styles.heading}>
          <h2 id="consultation-detail-title">{consultationWhenLabel(consultation.startUtc, timeZone)}</h2>
          <p>
            {appointmentTypeLabels[consultation.type]}
            {planned !== null ? ` · ${planned} min` : ""}
            {` · ${consultation.doctorName} · ${consultation.healthcarePlanName ?? "Particular"}`}
          </p>
        </div>
        <div className={styles.headerSide}>
          <AppointmentStatusBadge status={consultation.status} />
          {primary}
        </div>
      </header>

      {callout}
      {canSeeAgenda ? (
        <div className={styles.actions}>
          <Button type="button" variant="secondary" onClick={onAgenda}>Ver na agenda</Button>
          {consultation.status === "Confirmed" ? (
            <p className={styles.actionsHint}>
              Ao iniciar, o horário fica registrado. No atendimento você escolhe entre transcrição
              por IA e evolução manual, e escreve notas públicas ou privadas.
            </p>
          ) : null}
        </div>
      ) : null}
      {startError ? <InlineError>{startError}</InlineError> : null}

      {facts.length ? (
        <dl className={styles.facts}>
          {facts.map((fact) => (
            <div key={fact.label} className={clsx(fact.wide && styles.wide)}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {completed ? <ConsultationRecordTabs consultation={consultation} patientName={patientName} /> : null}
    </section>
  );
}
