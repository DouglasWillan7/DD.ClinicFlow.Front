import { HubConnectionBuilder, LogLevel } from "@microsoft/signalr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  Circle,
  Headphones,
  Mic,
  Pause,
  PenLine,
  Play,
  Sparkles,
  Stethoscope,
  Video,
} from "lucide-react";
import { createRef, Fragment, useEffect, useMemo, useRef, useState } from "react";
import type {
  Appointment,
  ConsultationRecord,
  ConsultationTranscript,
  TranscriptSegment,
  TranscriptSpeakerRole,
  TranscriptionAvailability,
  TranscriptionEvent,
  TranscriptionSession,
  TranscriptionSessionStatus,
} from "../../api/types";
import { getApiUrl } from "../../api/client";
import { Link, useNavigate } from "../../app/navigation";
import { type LeavePrompt, useUnsavedChangesGuard } from "../../app/unsavedChanges";
import { useAuth } from "../../auth/AuthProvider";
import { can } from "../../auth/permissions";
import { Button } from "../../components/Button";
import { ContextBar } from "../../components/ContextBar";
import { Dialog } from "../../components/Dialog";
import { ErrorBlock, InlineError, LoadingBlock } from "../../components/Feedback";
import { StatusBadge } from "../../components/StatusBadge";
import { appointmentTypeLabels } from "../appointments/appointmentLabels";
import {
  canOpenClinicalAppointment,
  canStartAppointment,
  isAppointmentInProgress,
} from "../appointments/appointmentStatus";
import { inProgressKey } from "../appointments/inProgress";
import { formatDateTimeInZone, useClinicTimeZone } from "../clinic/clinicTimeZone";
import { ConsultationNotesPanel } from "../patients/consultations/ConsultationNotesPanel";
import { consultationKeys, consultationsPath } from "../patients/consultations/consultationQueries";
import { type CallSurface, callSurfaceLabels, pickCallAudio } from "./callAudioCapture";
import { ImportantPointsPanel } from "./ImportantPointsPanel";
import {
  type ConsultationImportantPoint,
  consultationImportantPointsQueryKey,
  getConsultationImportantPoints,
  type ImportantPointEvidence,
} from "./importantPoints";
import { MicrophoneCaptureService, type CaptureConnectionState } from "./MicrophoneCaptureService";
import { mergeEvidenceRanges, renderTranscriptText, selectFirstEvidence } from "./transcriptEvidence";
import { groupTranscriptTurns } from "./transcriptTurns";
import { useManualRecordAutosave } from "./useManualRecordAutosave";
import styles from "./ConsultationTranscriptionPage.module.css";

type RecordTab = "ai" | "manual";

const liveSessionStatuses: readonly TranscriptionSessionStatus[] = [
  "Starting",
  "Recording",
  "Paused",
  "StopRequested",
  "Draining",
  "Recovering",
];

/** Sessões que uma captura nova pode continuar; em "StopRequested" e "Draining" já está encerrando. */
const resumableSessionStatuses: readonly TranscriptionSessionStatus[] = [
  "Starting",
  "Recording",
  "Paused",
  "Recovering",
];

// A captura do microfone vive nesta tela: sair dela interrompe a gravação.
const leaveWhileRecording: LeavePrompt = {
  title: "Sair do atendimento?",
  description:
    "A gravação fica pausada enquanto você estiver fora desta tela. O que já foi transcrito está guardado, e você retoma a gravação ao voltar.",
  stayLabel: "Continuar no atendimento",
  leaveLabel: "Pausar e sair",
  icon: <Mic size={20} />,
};

function currentTime() {
  return Date.now();
}
function formatTime(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
/** Duração do atendimento: passa a mostrar as horas quando passa de 59:59. */
function formatDuration(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  if (seconds < 3600) return formatTime(milliseconds);
  const hours = Math.floor(seconds / 3600);
  const rest = seconds % 3600;
  return `${hours}:${String(Math.floor(rest / 60)).padStart(2, "0")}:${String(rest % 60).padStart(2, "0")}`;
}
function initials(name: string) { return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase(); }
function formatAppointmentDate(value: string, timeZone: string) {
  return new Date(value).toLocaleString("pt-BR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone });
}
function speakerKey(streamNumber: number, speakerTag: number) { return `${streamNumber}:${speakerTag}`; }

interface VoiceSummary {
  key: string;
  streamNumber: number;
  speakerTag: number;
  role: TranscriptSpeakerRole;
  segmentCount: number;
}

/** Teleconsulta: o que aconteceu com a captura da videochamada e pede uma ação do médico. */
type CallNotice =
  | { kind: "cancelled" }
  | { kind: "unsupported" }
  | { kind: "noAudio"; surface: CallSurface | null }
  | { kind: "lost"; retry?: { surface: CallSurface | null } }
  | { kind: "leak" };

function noAudioCopy(surface: CallSurface | null) {
  if (surface === "browser") return "A aba foi compartilhada sem som. Escolha de novo e deixe ligado o compartilhamento de áudio da guia.";
  if (surface === "window") return "A janela foi compartilhada sem som: este navegador não capta o áudio de janelas. Escolha a aba da chamada ou a tela inteira com o áudio do sistema.";
  return "A tela foi compartilhada sem som. Escolha de novo e ligue o áudio do sistema no seletor.";
}

function callNoticeCopy(notice: CallNotice) {
  switch (notice.kind) {
    case "cancelled": return "Nenhuma chamada foi escolhida. Para gravar a teleconsulta, escolha a aba ou a janela da videochamada.";
    case "unsupported": return "Este navegador não capta o áudio da videochamada. Use o Chrome ou o Edge no computador, ou grave só o microfone.";
    case "noAudio": return noAudioCopy(notice.surface);
    case "lost": return notice.retry
      ? `${noAudioCopy(notice.retry.surface)} Seu microfone continua gravando.`
      : "A chamada deixou de ser capturada. Seu microfone continua gravando.";
    case "leak": return "Seu microfone está captando o som da chamada. Com fone de ouvido, a transcrição separa melhor quem falou.";
  }
}

/**
 * Tela do atendimento: o registro (transcrição por IA, evolução manual ou as duas), as notas do
 * médico, os pontos importantes e os dados da consulta. Chega-se a ela pela aba Atendimentos do
 * prontuário, pela agenda ou pelo Início; ao finalizar, volta para a aba com a consulta aberta.
 */
export function ConsultationTranscriptionPage({ appointmentId }: { appointmentId: string }) {
  const { request, session: auth } = useAuth();
  const timeZone = useClinicTimeZone();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const canReadRecord = can(auth, "ReadClinicalRecord");
  const canWriteClinicalRecord = can(auth, "WriteClinicalRecord");
  const appointment = useQuery({ queryKey: ["appointments", "detail", appointmentId], queryFn: () => request<Appointment>(`/appointments/${appointmentId}`) });
  const clinicalContentAllowed = appointment.data
    ? canOpenClinicalAppointment(appointment.data.status)
    : false;
  const transcript = useQuery({
    queryKey: ["transcription", appointmentId],
    queryFn: () => request<ConsultationTranscript>(`/consultations/${appointmentId}/transcription`),
    enabled: clinicalContentAllowed,
  });
  const record = useQuery({
    queryKey: consultationKeys.record(appointmentId),
    queryFn: () => request<ConsultationRecord>(`/consultations/${appointmentId}/record`),
    enabled: clinicalContentAllowed && canReadRecord,
  });
  const availability = useQuery({
    queryKey: consultationKeys.transcriptionAvailability,
    queryFn: () => request<TranscriptionAvailability>("/consultations/transcription-availability"),
    enabled: clinicalContentAllowed && canWriteClinicalRecord,
  });
  // A mesma consulta do painel de pontos: só conta o que falta revisar ao finalizar.
  const points = useQuery({
    queryKey: consultationImportantPointsQueryKey(appointmentId),
    queryFn: () => getConsultationImportantPoints(request, appointmentId),
    enabled: clinicalContentAllowed && canWriteClinicalRecord,
  });
  const manual = useManualRecordAutosave({
    appointmentId,
    serverText: record.data?.manualText ?? "",
    serverSavedAtUtc: record.data?.manualTextUpdatedAtUtc ?? null,
  });
  const [liveSession, setSession] = useState<TranscriptionSession | null>(null);
  const [liveSegments, setSegments] = useState<TranscriptSegment[] | null>(null);
  const [partial, setPartial] = useState<TranscriptionEvent | null>(null);
  const [connection, setConnection] = useState<CaptureConnectionState>("closed");
  const [error, setError] = useState<string | null>(null);
  const [callNotice, setCallNotice] = useState<CallNotice | null>(null);
  // Superfície da chamada capturada agora (null quando o navegador não diz qual); undefined sem chamada.
  const [callSurface, setCallSurface] = useState<CallSurface | null | undefined>(undefined);
  const [correctingSpeaker, setCorrectingSpeaker] = useState<string | null>(null);
  const [now, setNow] = useState(currentTime);
  const [tab, setTab] = useState<RecordTab | null>(null);
  const [starting, setStarting] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const captureRef = useRef<MicrophoneCaptureService | null>(null);
  // A captura some quando a tela é fechada ou recarregada, mas a sessão continua aberta na API.
  const [capturing, setCapturing] = useState(false);
  const leaveRef = useRef<{ request: typeof request; sessionId: string | null }>({ request, sessionId: null });
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const autoScrollRef = useRef(true);
  const evidenceTimeoutRef = useRef<number | null>(null);
  const [activeEvidence, setActiveEvidence] = useState<{
    pointId: string;
    evidence: ImportantPointEvidence[];
  } | null>(null);

  const session = liveSession ?? transcript.data?.session ?? null;
  const { refetch: refetchTranscript } = transcript;
  const segments = useMemo(() => [...(liveSegments ?? transcript.data?.segments ?? [])]
    .sort((a, b) => a.startTimeMs - b.startTimeMs || a.sequence - b.sequence), [liveSegments, transcript.data?.segments]);
  const segmentRefs = useMemo(() => new Map(segments.map((segment) => [segment.id, createRef<HTMLElement>()])), [segments]);
  const display = useMemo(() => [...segments, ...(partial ? [{ id: "partial", sequence: partial.sequence, providerStreamNumber: partial.streamNumber,
    providerSpeakerTag: partial.speakerTag, speakerRole: partial.speakerRole, startTimeMs: partial.startTimeMs,
    endTimeMs: partial.endTimeMs, text: partial.text }] : [])], [partial, segments]);
  const voices = useMemo(() => {
    const detected = new Map<string, VoiceSummary>();
    for (const item of display) {
      if (item.providerSpeakerTag === null) continue;
      const key = speakerKey(item.providerStreamNumber, item.providerSpeakerTag);
      const current = detected.get(key);
      detected.set(key, {
        key,
        streamNumber: item.providerStreamNumber,
        speakerTag: item.providerSpeakerTag,
        role: item.speakerRole === "Unknown" ? current?.role ?? "Unknown" : item.speakerRole,
        segmentCount: (current?.segmentCount ?? 0) + (item.id === "partial" ? 0 : 1),
      });
    }
    return [...detected.values()].sort((a, b) => a.streamNumber - b.streamNumber || a.speakerTag - b.speakerTag);
  }, [display]);
  // Falas seguidas da mesma pessoa viram um bloco, com nome e horário uma vez só.
  const turns = useMemo(() => groupTranscriptTurns(display), [display]);
  useEffect(() => {
    if (!auth || !clinicalContentAllowed) return;
    const hub = new HubConnectionBuilder().withUrl(getApiUrl("/hubs/transcription"), { accessTokenFactory: () => auth.tokens.accessToken })
      .withAutomaticReconnect().configureLogging(LogLevel.None).build();
    hub.on("TranscriptionPartial", (event: TranscriptionEvent) => setPartial(event));
    hub.on("TranscriptionFinal", (event: TranscriptionEvent) => {
      setPartial(null);
      if (!event.segmentId) {
        void refetchTranscript();
        return;
      }
      const segmentId = event.segmentId;
      setSegments((current) => [...(current ?? transcript.data?.segments ?? []).filter((item) => item.id !== segmentId), {
        id: segmentId, sequence: event.sequence, providerStreamNumber: event.streamNumber,
        providerSpeakerTag: event.speakerTag, speakerRole: event.speakerRole, startTimeMs: event.startTimeMs,
        endTimeMs: event.endTimeMs, text: event.text,
      }].sort((a, b) => a.startTimeMs - b.startTimeMs || a.sequence - b.sequence));
    });
    hub.on("TranscriptionPaused", () => setSession((value) => value ? { ...value, status: "Paused" } : value));
    hub.on("TranscriptionResumed", () => setSession((value) => value ? { ...value, status: "Recording" } : value));
    hub.on("TranscriptionCompleted", () => setSession((value) => value ? { ...value, status: "Completed", endedAtUtc: new Date().toISOString() } : value));
    hub.on("TranscriptionError", () => { setConnection("degraded"); setError("A transcrição está em recuperação. O áudio recebido foi preservado."); });
    hub.on("importantPointsUpdated", (event: { appointmentId: string }) => {
      if (event.appointmentId !== appointmentId) return;
      void queryClient.invalidateQueries({
        queryKey: ["consultation-important-points", appointmentId],
      });
    });
    void hub.start().then(() => hub.invoke("JoinConsultation", appointmentId), () => setError("Eventos ao vivo desconectados. Tentando reconectar…"));
    return () => { void hub.stop(); };
  }, [appointmentId, auth, clinicalContentAllowed, queryClient, refetchTranscript, transcript.data?.segments]);

  // O relógio anda enquanto o atendimento está aberto ou há gravação em curso.
  const ticking = appointment.data?.status === "InProgress" ||
    Boolean(session && session.status !== "Completed" && session.status !== "Failed");
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000); return () => window.clearInterval(timer);
  }, [ticking]);
  useEffect(() => {
    const element = transcriptRef.current; if (!element || !autoScrollRef.current) return;
    element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [partial, segments]);
  const recordingHere = capturing && session?.status === "Recording";
  useUnsavedChangesGuard(recordingHere, leaveWhileRecording);
  useEffect(() => {
    leaveRef.current = { request, sessionId: recordingHere && session ? session.id : null };
  }, [recordingHere, request, session]);
  useEffect(() => () => {
    void captureRef.current?.stop();
    // Saída no meio da gravação: a sessão fica pausada na API, com as últimas falas fechadas,
    // e a tela oferece "Retomar gravação" na volta. Se a página for recarregada isto não roda,
    // e a retomada funciona do mesmo jeito.
    const { request: send, sessionId } = leaveRef.current;
    if (sessionId) void send(`/transcription-sessions/${sessionId}/pause`, { method: "POST" }).catch(() => undefined);
    if (evidenceTimeoutRef.current !== null) window.clearTimeout(evidenceTimeoutRef.current);
  }, []);

  const aiAvailable = availability.data?.available !== false;
  const hasTranscript = segments.length > 0;
  const hasManualText = manual.text.trim().length > 0;
  const recordingLive = Boolean(session && liveSessionStatuses.includes(session.status));
  // Sessão aberta sem captura nesta tela: o médico saiu e voltou, recarregou a página ou o
  // microfone não chegou a abrir. Nada está sendo gravado até ele retomar.
  const detached = Boolean(session && resumableSessionStatuses.includes(session.status)) && !capturing;
  // Sem IA disponível, a evolução manual é a forma de registro; com algo já registrado, abre o que existe.
  const defaultTab: RecordTab = !aiAvailable
    ? "manual"
    : hasTranscript || recordingLive
      ? "ai"
      : hasManualText ? "manual" : "ai";
  const activeTab = tab ?? defaultTab;

  const scrollToEvidence = (point: ConsultationImportantPoint) => {
    const firstEvidence = selectFirstEvidence(point.evidence);
    if (!firstEvidence) return;
    const container = transcriptRef.current;
    const target = segmentRefs.get(firstEvidence.segmentId)?.current;
    if (!container || !target) return;

    if (evidenceTimeoutRef.current !== null) window.clearTimeout(evidenceTimeoutRef.current);
    setActiveEvidence({ pointId: point.id, evidence: point.evidence });
    autoScrollRef.current = false;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollTo({
      top: Math.max(0, target.offsetTop - container.offsetTop - 12),
      behavior: reducedMotion ? "auto" : "smooth",
    });
    target.focus({ preventScroll: true });
    evidenceTimeoutRef.current = window.setTimeout(() => {
      setActiveEvidence(null);
      evidenceTimeoutRef.current = null;
    }, 1_500);
  };
  const navigateToEvidence = (point: ConsultationImportantPoint) => {
    if (activeTab === "ai") {
      scrollToEvidence(point);
      return;
    }
    // O trecho está na transcrição: abre a aba e rola depois que ela aparecer.
    setTab("ai");
    window.requestAnimationFrame(() => scrollToEvidence(point));
  };

  const elapsed = session ? (session.endedAtUtc ? new Date(session.endedAtUtc).getTime() : now) - new Date(session.startedAtUtc).getTime() : 0;
  const status = session?.status ?? "idle";
  const appointmentStatus = appointment.data?.status;
  const statusCopy = useMemo(() => {
    if (detached) return "Gravação pausada";
    if (status === "Recording") return connection === "degraded" ? "Reconectando" : "Gravando";
    if (status === "Paused") return "Gravação pausada";
    if (status === "Starting") return "Iniciando";
    if (status === "Recovering") return "Recuperando";
    if (status === "StopRequested" || status === "Draining") return "Finalizando";
    if (status === "Completed") return "Gravação concluída";
    if (status === "Failed") return "Falha na transcrição";
    if (appointmentStatus === "Completed") return "Sem gravação neste atendimento";
    if (appointmentStatus === "InProgress") return "Pronta para gravar";
    return "Inicie o atendimento para gravar";
  }, [appointmentStatus, connection, detached, status]);

  async function startConsultation() {
    setError(null);
    setStarting(true);
    try {
      const started = await request<Appointment>(
        `/appointments/${appointmentId}/start`,
        { method: "POST" },
      );
      queryClient.setQueryData(["appointments", "detail", appointmentId], started);
      void queryClient.invalidateQueries({ queryKey: inProgressKey });
      void queryClient.invalidateQueries({ queryKey: consultationKeys.patient(started.patientId) });
      void queryClient.invalidateQueries({ queryKey: consultationKeys.record(appointmentId) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível iniciar o atendimento.");
    } finally {
      setStarting(false);
    }
  }
  /**
   * Na teleconsulta a gravação leva o áudio da videochamada junto do microfone, em canais
   * separados, e a API já sabe quem é o médico e quem é o paciente. `withCall` falso é a saída
   * do médico que não quer ou não consegue capturar a chamada: grava só o microfone, como presencial.
   * Com a sessão já aberta e sem captura nesta tela, o mesmo caminho retoma a gravação: a API
   * devolve a sessão ativa e diz de onde a captura nova continua.
   */
  async function startRecording(withCall = appointment.data?.type === "Teleconsultation") {
    setError(null);
    setCallNotice(null);
    if (!appointment.data || !isAppointmentInProgress(appointment.data.status)) return;
    let call: MediaStream | null = null;
    if (withCall) {
      // O seletor de compartilhamento só abre logo depois do clique: nada pode ser aguardado antes.
      const picked = await pickCallAudio();
      if (!picked.ok) {
        setCallNotice(picked.reason === "noAudio" ? { kind: "noAudio", surface: picked.surface } : { kind: picked.reason });
        return;
      }
      call = picked.stream;
      setCallSurface(picked.surface);
    }
    try {
      const active = await request<TranscriptionSession>(`/consultations/${appointmentId}/transcription/start`, { method: "POST" });
      setSession(active);
      const resumeFrom = active.lastAudioSequence > 0 || active.status !== "Starting"
        ? { sequence: active.lastAudioSequence, offsetMs: active.resumeOffsetMs ?? 0 }
        : undefined;
      const capture = new MicrophoneCaptureService(active.id, () => auth!.tokens.accessToken, {
        onConnectionState: setConnection,
        onDeviceLost: () => setError("O microfone foi desconectado. Pause a gravação e escolha outro dispositivo."),
        onError: (value) => setError(value.message),
        onCallLost: () => { setCallSurface(undefined); setCallNotice({ kind: "lost" }); },
        onCallLeak: () => setCallNotice((value) => value ?? { kind: "leak" }),
      }, { call, resumeFrom });
      captureRef.current = capture; setCapturing(true); await capture.start();
      setSession((value) => value ? { ...value, status: "Recording" } : value);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível iniciar a gravação.");
      setCallSurface(undefined);
      await captureRef.current?.stop(); captureRef.current = null; setCapturing(false);
      call?.getTracks().forEach((track) => track.stop());
    }
  }
  async function reconnectCall() {
    const picked = await pickCallAudio();
    if (!picked.ok) {
      if (picked.reason === "noAudio") setCallNotice({ kind: "lost", retry: { surface: picked.surface } });
      return;
    }
    try {
      captureRef.current?.attachCall(picked.stream);
      setCallSurface(picked.surface);
      setCallNotice(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível reconectar a chamada.");
    }
  }
  async function pause() { if (!session) return; await captureRef.current?.pause(); await request(`/transcription-sessions/${session.id}/pause`, { method: "POST" }); setSession({ ...session, status: "Paused" }); }
  async function resume() { if (!session) return; await request(`/transcription-sessions/${session.id}/resume`, { method: "POST" }); await captureRef.current?.resume(); setSession({ ...session, status: "Recording" }); }
  async function finishConsultation() {
    setFinishing(true);
    setFinishError(null);
    try {
      await manual.flush();
    } catch {
      setFinishError("Não foi possível salvar a evolução. Confira a conexão e tente de novo.");
      setFinishing(false);
      return;
    }
    try {
      // A gravação é encerrada antes, para os últimos trechos entrarem no registro.
      if (session && liveSessionStatuses.includes(session.status)) {
        setSession({ ...session, status: "StopRequested" });
        await captureRef.current?.stop(); captureRef.current = null; setCapturing(false);
        await request(`/transcription-sessions/${session.id}/finish`, { method: "POST" });
      }
      const completed = await request<Appointment>(
        `/appointments/${appointmentId}/complete`,
        { method: "POST" },
      );
      queryClient.setQueryData(["appointments", "detail", appointmentId], completed);
      void queryClient.invalidateQueries({ queryKey: inProgressKey });
      void queryClient.invalidateQueries({ queryKey: consultationKeys.patient(completed.patientId) });
      void queryClient.invalidateQueries({ queryKey: consultationKeys.record(appointmentId) });
      void queryClient.invalidateQueries({ queryKey: ["transcription", appointmentId] });
      setFinishOpen(false);
      navigate(consultationsPath(completed.patientId, appointmentId));
    } catch (cause) {
      setFinishError(cause instanceof Error ? cause.message : "Não foi possível finalizar o atendimento.");
    } finally {
      setFinishing(false);
    }
  }
  async function correctSpeaker(streamNumber: number, speakerTag: number, role: Exclude<TranscriptSpeakerRole, "Unknown">) {
    if (!session) return;
    const key = `${streamNumber}:${speakerTag}`;
    setCorrectingSpeaker(key); setError(null);
    try {
      await request(`/transcription-sessions/${session.id}/speaker`, {
        method: "PUT",
        body: JSON.stringify({ providerStreamNumber: streamNumber, providerSpeakerTag: speakerTag, role }),
      });
      setSegments((current) => (current ?? transcript.data?.segments ?? []).map((item) =>
        item.providerStreamNumber === streamNumber && item.providerSpeakerTag === speakerTag
          ? { ...item, speakerRole: role }
          : item));
      setPartial((current) => current?.streamNumber === streamNumber && current.speakerTag === speakerTag
        ? { ...current, speakerRole: role }
        : current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível identificar esta voz.");
    } finally {
      setCorrectingSpeaker((current) => current === key ? null : current);
    }
  }

  if (appointment.isLoading) return <LoadingBlock label="Abrindo o atendimento…" />;
  if (appointment.isError || !appointment.data) return <ErrorBlock message="Não foi possível abrir o atendimento." retry={() => { void appointment.refetch(); }} />;
  const current = appointment.data;
  const backToConsultations = consultationsPath(current.patientId, appointmentId);
  if (!clinicalContentAllowed) {
    const accessRequired = current.status === "AccessRequired";
    return (
      <div className={styles.page}>
        <section className={styles.accessState} aria-labelledby="access-state-title">
          <AlertCircle aria-hidden="true" />
          <div>
            <h1 id="access-state-title">
              {accessRequired
                ? "Acesso aos dados necessário"
                : "Aguardando confirmação do paciente"}
            </h1>
            <p>
              Esta consulta não pode ser iniciada até que o paciente confirme o
              agendamento e o compartilhamento dos dados com o médico.
            </p>
            <Link to={backToConsultations}>Voltar para os atendimentos</Link>
          </div>
        </section>
      </div>
    );
  }
  if (transcript.isLoading) return <LoadingBlock label="Abrindo o atendimento…" />;
  if (transcript.isError) return <ErrorBlock message="Não foi possível abrir o atendimento." retry={() => { void transcript.refetch(); }} />;
  const doctorName = auth?.name?.trim() || "Médico";
  const appointmentDate = formatAppointmentDate(current.startUtc, timeZone);
  const plannedMinutes = Math.max(0, Math.round((new Date(current.endUtc).getTime() - new Date(current.startUtc).getTime()) / 60_000));
  const actualMinutes = current.actualStartUtc && current.actualEndUtc
    ? Math.max(0, Math.round((new Date(current.actualEndUtc).getTime() - new Date(current.actualStartUtc).getTime()) / 60_000))
    : null;
  const inProgress = isAppointmentInProgress(current.status);
  const completed = current.status === "Completed";
  const consultationElapsed = current.actualStartUtc ? now - new Date(current.actualStartUtc).getTime() : 0;
  const statusState = detached ? "paused"
    : status === "Recording" && connection !== "degraded" ? "recording"
    : status === "Paused" ? "paused"
      : status === "Completed" ? "completed"
        : status === "Failed" ? "failed"
          : status === "idle" ? "idle" : "processing";
  const voiceNumberByKey = new Map(voices.map((voice, index) => [voice.key, index + 1]));
  const unknownSegmentCount = segments.filter((item) => item.speakerRole === "Unknown").length;
  const canRecord = inProgress && canWriteClinicalRecord && aiAvailable;
  const teleconsultation = current.type === "Teleconsultation";
  // Na teleconsulta gravada com a chamada, o canal já diz quem falou: não há voz a identificar.
  const showVoiceStrip = voices.length > 0 &&
    !(teleconsultation && voices.every((voice) => voice.role !== "Unknown"));
  const canEditManual = inProgress && (record.data?.capabilities.canEditRecord ?? false);
  const draftPointCount = (points.data?.points ?? []).filter((point) => point.status === "Draft").length;

  const displayNameFor = (role: TranscriptSpeakerRole, streamNumber: number, tag: number | null) => {
    if (role === "Doctor") return doctorName;
    if (role === "Patient") return current.patientName;
    if (tag === null) return "Voz não identificada";
    return `Voz ${voiceNumberByKey.get(speakerKey(streamNumber, tag)) ?? ""} · não identificada`;
  };

  const saveCopy = manual.state === "pending" || manual.state === "saving"
    ? "Salvando…"
    : manual.state === "error"
      ? null
      : manual.savedAtUtc
        ? `Salva às ${formatDateTimeInZone(manual.savedAtUtc, timeZone, { timeStyle: "short" })}`
        : "A evolução é salva sozinha enquanto você escreve.";

  return <div className={styles.page}>
    {/* O h1 da tela é "Registro do atendimento", no painel abaixo. */}
    <ContextBar
      back={{ label: "Voltar para os atendimentos", to: backToConsultations }}
      // Três itens, como nas abas do paciente: a 390px um quarto não cabe. A seta volta à aba
      // Atendimentos, e o contador já diz que o atendimento está em andamento.
      crumbs={[
        { label: "Pacientes", to: "/app/pacientes" },
        { label: current.patientName, to: `/app/pacientes/${current.patientId}`, truncate: true },
        { label: "Atendimento" },
      ]}
      counter={inProgress && current.actualStartUtc ? (
        <span className={styles.clock}>
          <i aria-hidden="true" />
          Em atendimento · <time>{formatDuration(consultationElapsed)}</time>
        </span>
      ) : undefined}
      action={
        <>
          {canStartAppointment(current.status) && canWriteClinicalRecord ? (
            <Button shape="pill" loading={starting} loadingLabel="Iniciando…" onClick={() => void startConsultation()}>
              <Stethoscope size={17} aria-hidden="true" />
              Iniciar atendimento
            </Button>
          ) : null}
          {inProgress && canWriteClinicalRecord ? (
            <Button shape="pill" onClick={() => { setFinishError(null); setFinishOpen(true); }}>
              <Check size={17} aria-hidden="true" />
              Finalizar atendimento
            </Button>
          ) : null}
          {completed ? <StatusBadge tone="success" icon={Check} className={styles.completedBadge}>Atendimento finalizado</StatusBadge> : null}
        </>
      }
    />
    <div className={styles.contentGrid}>
      <section className={styles.transcriptPanel} aria-labelledby="record-title">
        <div className={styles.panelHeading}>
          <div><h1 id="record-title">Registro do atendimento</h1><p>{appointmentTypeLabels[current.type]} · {appointmentDate}</p></div>
        </div>
        <div className={styles.recordTabs} role="tablist" aria-label="Forma de registro">
          <button
            type="button"
            role="tab"
            id="record-tab-ai"
            aria-controls="record-panel-ai"
            aria-selected={activeTab === "ai"}
            className={styles.recordTab}
            onClick={() => setTab("ai")}
          >
            <Sparkles size={17} aria-hidden="true" />
            Transcrição por IA
            {hasTranscript ? <span className={styles.tabDot} aria-label="com conteúdo" /> : null}
          </button>
          <button
            type="button"
            role="tab"
            id="record-tab-manual"
            aria-controls="record-panel-manual"
            aria-selected={activeTab === "manual"}
            className={styles.recordTab}
            onClick={() => setTab("manual")}
          >
            <PenLine size={17} aria-hidden="true" />
            Evolução manual
            {hasManualText ? <span className={styles.tabDot} aria-label="com conteúdo" /> : null}
          </button>
        </div>

        <div className={styles.tabPanel} role="tabpanel" id="record-panel-ai" aria-labelledby="record-tab-ai" hidden={activeTab !== "ai"}>
          {!aiAvailable ? (
            <div className={styles.unavailable} role="status">
              <AlertCircle aria-hidden="true" />
              <div>
                <strong>Transcrição por IA indisponível</strong>
                <p>O serviço de transcrição não está disponível agora. Registre pela evolução manual; o atendimento segue igual.</p>
                <Button type="button" variant="secondary" onClick={() => setTab("manual")}>
                  <PenLine size={17} aria-hidden="true" />
                  Escrever a evolução
                </Button>
              </div>
            </div>
          ) : null}
          {aiAvailable || session ? <div className={styles.recorder}>
            <div className={styles.status} data-state={statusState} role="status" aria-live="polite">
              {statusState === "completed" ? <Check aria-hidden="true" /> : statusState === "failed" ? <AlertCircle aria-hidden="true" /> : <Circle fill="currentColor" aria-hidden="true" />}
              <strong>{statusCopy}</strong>{session ? <time>{formatTime(elapsed)}</time> : null}
              {statusState === "recording" ? <span className={styles.equalizer} aria-hidden="true">{[0, 1, 2, 3, 4].map((bar) => <i key={bar} />)}</span> : null}
            </div>
            {canRecord ? (
              <div className={styles.recorderActions}>
                {!session || status === "Failed" ? <Button onClick={() => void startRecording()}><Mic size={17} aria-hidden="true" /> Gravar</Button> : null}
                {detached ? <Button onClick={() => void startRecording()}><Mic size={17} aria-hidden="true" /> Retomar gravação</Button> : null}
                {status === "Recording" && !detached ? <Button variant="secondary" onClick={() => void pause()}><Pause size={17} aria-hidden="true" /> Pausar</Button> : null}
                {status === "Paused" && !detached ? <Button onClick={() => void resume()}><Play size={17} aria-hidden="true" /> Retomar</Button> : null}
              </div>
            ) : null}
          </div> : null}
          {canRecord && teleconsultation && (!session || detached) && !callNotice ? (
            <p className={styles.callHint}>
              Ao gravar, escolha a aba ou a janela da videochamada. O áudio dela entra como a fala de {current.patientName}.
            </p>
          ) : null}
          {status === "Recording" && !detached && callSurface !== undefined ? (
            <p className={styles.callLink}>
              <Video aria-hidden="true" />
              Videochamada conectada{callSurface ? ` · ${callSurfaceLabels[callSurface]}` : ""}
            </p>
          ) : null}
          {callNotice ? (
            <div
              className={styles.callNotice}
              data-tone={callNotice.kind === "leak" ? "warning" : callNotice.kind === "lost" ? "danger" : "info"}
              role={callNotice.kind === "leak" ? "status" : "alert"}
            >
              {callNotice.kind === "leak" ? <Headphones aria-hidden="true" /> : <Video aria-hidden="true" />}
              <div>
                <p>{callNoticeCopy(callNotice)}</p>
                <div className={styles.callNoticeActions}>
                  {callNotice.kind === "cancelled" || callNotice.kind === "noAudio" ? (
                    <Button type="button" onClick={() => void startRecording(true)}>Escolher a chamada</Button>
                  ) : null}
                  {callNotice.kind === "cancelled" || callNotice.kind === "noAudio" || callNotice.kind === "unsupported" ? (
                    <Button type="button" variant="secondary" onClick={() => void startRecording(false)}>
                      <Mic size={17} aria-hidden="true" /> Gravar só o microfone
                    </Button>
                  ) : null}
                  {callNotice.kind === "lost" ? (
                    <Button type="button" onClick={() => void reconnectCall()}>Reconectar chamada</Button>
                  ) : null}
                  {callNotice.kind === "leak" ? (
                    <Button type="button" variant="secondary" onClick={() => setCallNotice(null)}>Entendi</Button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
          {detached ? (
            <p className={styles.pauseNotice}><Pause aria-hidden="true" />A gravação não está captando o áudio da consulta agora. O que já foi transcrito está guardado{canRecord ? "; retome para continuar." : "."}</p>
          ) : status === "Paused" ? (
            <p className={styles.pauseNotice}><Pause aria-hidden="true" />Gravação pausada: o áudio da consulta não está sendo capturado.</p>
          ) : null}
          {error ? <p className={styles.error} role="alert"><AlertCircle aria-hidden="true" />{error}</p> : null}
          {showVoiceStrip ? (
            <section className={styles.voiceStrip} aria-labelledby="voices-title">
              <div className={styles.voiceHeading}>
                <h2 id="voices-title">Identificação das vozes</h2>
                <span>{voices.length}</span>
                <p>A IA separa as vozes; você indica quem é quem. Vale para todas as falas do mesmo bloco de gravação.</p>
              </div>
              <div className={styles.voiceList}>
                {voices.map((voice, index) => {
                  const voiceName = displayNameFor(voice.role, voice.streamNumber, voice.speakerTag);
                  return <div className={styles.voiceItem} data-role={voice.role.toLowerCase()} key={voice.key}>
                    <div className={styles.voiceIdentity}><span className={styles.voiceAvatar} aria-hidden="true">{voice.role === "Unknown" ? `V${index + 1}` : initials(voiceName)}</span>
                      <span><strong>{voiceName}</strong><small>Voz {index + 1} · {voice.segmentCount} {voice.segmentCount === 1 ? "fala" : "falas"}</small></span></div>
                    <div className={styles.roleChoices} aria-label={`Identificar voz ${index + 1}`}>
                      <button type="button" aria-label={`Identificar voz ${index + 1} como Médico`} aria-pressed={voice.role === "Doctor"} disabled={correctingSpeaker === voice.key}
                        onClick={() => voice.role === "Doctor" ? undefined : void correctSpeaker(voice.streamNumber, voice.speakerTag, "Doctor")}>Médico</button>
                      <button type="button" aria-label={`Identificar voz ${index + 1} como Paciente`} aria-pressed={voice.role === "Patient"} disabled={correctingSpeaker === voice.key}
                        onClick={() => voice.role === "Patient" ? undefined : void correctSpeaker(voice.streamNumber, voice.speakerTag, "Patient")}>Paciente</button>
                    </div>
                  </div>;
                })}
              </div>
            </section>
          ) : null}
          {display.length > 0 ? (
            <div className={styles.legend} aria-label="Participantes da transcrição">
              <span><i data-role="doctor" />{doctorName} — médico</span>
              <span><i data-role="patient" />{current.patientName} — paciente</span>
              {voices.some((voice) => voice.role === "Unknown") ? <span><i data-role="unknown" />voz a identificar</span> : null}
            </div>
          ) : null}
          <div className={styles.transcript} ref={transcriptRef} role="region" aria-label="Falas transcritas" onScroll={(event) => { const element = event.currentTarget; autoScrollRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80; }}>
            {display.length === 0 ? <div className={styles.empty}><Mic aria-hidden="true" /><h2>A conversa aparecerá aqui</h2><p>{completed ? "Nada foi gravado neste atendimento." : "Clique em “Gravar” quando médico e paciente estiverem prontos."}</p></div> : turns.map((turn) => {
              const name = displayNameFor(turn.role, turn.streamNumber, turn.speakerTag);
              const voiceNumber = turn.speakerTag === null ? null : voiceNumberByKey.get(speakerKey(turn.streamNumber, turn.speakerTag));
              const avatarText = turn.role === "Unknown" && voiceNumber ? `V${voiceNumber}` : initials(name);
              const live = turn.items.some((item) => item.id === "partial");
              const evidenceActive = turn.items.some((item) =>
                activeEvidence?.evidence.some((evidence) => evidence.segmentId === item.id));
              return <article
                className={turn.items.every((item) => item.id === "partial") ? styles.partial : styles.segment}
                data-role={turn.role.toLowerCase()}
                data-evidence-active={evidenceActive ? "true" : undefined}
                key={turn.key}
              >
                <span className={styles.avatar} aria-hidden="true">{avatarText}</span>
                <div className={styles.segmentBody}><header><strong>{name}</strong><time>{formatTime(turn.startTimeMs)}</time></header>
                  <p>{turn.items.map((item, index) => {
                    const separator = index > 0 ? " " : null;
                    if (item.id === "partial") return <Fragment key="partial">{separator}<span className={styles.partialText}>{item.text}</span></Fragment>;
                    // Cada trecho é o alvo da evidência de um ponto importante: foco, rolagem e destaque.
                    const itemEvidence = activeEvidence?.evidence.filter((evidence) => evidence.segmentId === item.id) ?? [];
                    return <Fragment key={item.id}>{separator}<span
                      className={styles.fragment}
                      data-segment-id={item.id}
                      data-evidence-active={itemEvidence.length > 0 ? "true" : undefined}
                      tabIndex={-1}
                      ref={segmentRefs.get(item.id)}
                    >{renderTranscriptText(item.text, mergeEvidenceRanges(item.text, itemEvidence))}</span></Fragment>;
                  })}</p>
                  {live ? <small className={styles.typing}><span aria-hidden="true"><i /><i /><i /></span>Transcrevendo…</small> : null}</div>
              </article>;
            })}
          </div>
        </div>

        <div className={styles.tabPanel} role="tabpanel" id="record-panel-manual" aria-labelledby="record-tab-manual" hidden={activeTab !== "manual"}>
          <div className={styles.manualPanel}>
            {status === "Recording" && !detached ? (
              <p className={styles.recordingBanner}>
                <Mic aria-hidden="true" />
                A gravação por IA continua enquanto você escreve · {formatTime(elapsed)}
              </p>
            ) : null}
            <label htmlFor="manual-record">Evolução do atendimento</label>
            <p id="manual-record-hint" className={styles.manualHint}>
              {canEditManual
                ? "Escreva com suas palavras: queixa, história, exame físico, hipóteses e conduta."
                : completed
                  ? "O atendimento foi finalizado: a evolução fica como foi registrada."
                  : "Inicie o atendimento para escrever a evolução."}
            </p>
            {!canReadRecord ? null : record.isLoading ? (
              <LoadingBlock label="Carregando a evolução…" />
            ) : record.isError ? (
              <ErrorBlock message="Não foi possível carregar a evolução." retry={() => void record.refetch()} />
            ) : canEditManual ? (
              <>
                <textarea
                  id="manual-record"
                  className={styles.manualText}
                  value={manual.text}
                  aria-describedby="manual-record-hint manual-record-status"
                  placeholder="Queixa: …"
                  onChange={(event) => manual.setText(event.target.value)}
                  onBlur={() => void manual.flush().catch(() => undefined)}
                />
                <p id="manual-record-status" className={styles.saveState} role="status">
                  {saveCopy ?? (
                    <>
                      <span className={styles.saveError}>Não foi possível salvar a evolução.</span>
                      <Button type="button" variant="ghost" onClick={() => void manual.flush().catch(() => undefined)}>
                        Tentar de novo
                      </Button>
                    </>
                  )}
                </p>
              </>
            ) : (
              <p id="manual-record" className={styles.manualReadOnly}>
                {manual.text.trim() || "Nenhuma evolução escrita neste atendimento."}
              </p>
            )}
          </div>
        </div>
      </section>

      <aside className={styles.sideColumn} aria-label="Notas e contexto do atendimento">
        {canReadRecord ? (
          record.isLoading ? (
            <section className={styles.notesCard}><LoadingBlock label="Carregando as notas…" /></section>
          ) : record.isError ? (
            <section className={styles.notesCard}><ErrorBlock message="Não foi possível carregar as notas." retry={() => void record.refetch()} /></section>
          ) : record.data ? (
            <ConsultationNotesPanel
              className={styles.notesCard}
              appointmentId={appointmentId}
              notes={record.data.notes}
              canAddNotes={record.data.capabilities.canAddNotes}
              completed={completed}
              order="newest"
              composer={completed ? "collapsed" : "open"}
            />
          ) : null
        ) : null}
        {canWriteClinicalRecord ? <div className={styles.pointsSlot}>
          <ImportantPointsPanel
            appointmentId={appointmentId}
            sessionId={session?.id ?? null}
            unknownSegmentCount={unknownSegmentCount}
            onNavigateToEvidence={navigateToEvidence}
          />
        </div> : null}
        <section className={styles.detailsPanel} aria-labelledby="details-title">
          <h2 id="details-title">Dados da consulta</h2>
          <dl><dt>Paciente</dt><dd>{current.patientName}</dd>
            <dt>Tipo</dt><dd>{appointmentTypeLabels[current.type]}</dd>
            <dt>Início agendado</dt><dd>{appointmentDate}</dd>
            <dt>Duração prevista</dt><dd>{plannedMinutes} min</dd>
            {current.actualStartUtc ? <><dt>Início efetivo</dt><dd>{formatAppointmentDate(current.actualStartUtc, timeZone)}</dd></> : null}
            {current.actualEndUtc ? <><dt>Término efetivo</dt><dd>{formatAppointmentDate(current.actualEndUtc, timeZone)}</dd></> : null}
            {actualMinutes !== null ? <><dt>Duração efetiva</dt><dd>{actualMinutes} min</dd></> : null}</dl>
        </section>
      </aside>
    </div>

    {finishOpen ? (
      <Dialog
        title="Finalizar atendimento?"
        description="O horário de término fica registrado e o registro deixa de ser editável. Ainda dá para acrescentar notas depois."
        dismissible={!finishing}
        onClose={() => { if (!finishing) setFinishOpen(false); }}
        footer={
          <>
            <Button type="button" variant="secondary" disabled={finishing} onClick={() => setFinishOpen(false)}>
              Voltar ao atendimento
            </Button>
            <Button type="button" loading={finishing} loadingLabel="Finalizando…" onClick={() => void finishConsultation()}>
              Finalizar atendimento
            </Button>
          </>
        }
      >
        <div className={styles.finishNotes}>
          {recordingLive ? (
            <p><Mic aria-hidden="true" />A gravação será encerrada e a transcrição, concluída.</p>
          ) : null}
          {draftPointCount > 0 ? (
            <p>
              <Sparkles aria-hidden="true" />
              {draftPointCount === 1
                ? "1 ponto importante sugerido ainda não foi revisado e não entra no registro."
                : `${draftPointCount} pontos importantes sugeridos ainda não foram revisados e não entram no registro.`}
            </p>
          ) : null}
          {!hasTranscript && !hasManualText && !recordingLive ? (
            <p data-tone="warning"><AlertCircle aria-hidden="true" />O registro está vazio: nada foi gravado nem escrito neste atendimento.</p>
          ) : null}
          {finishError ? <InlineError>{finishError}</InlineError> : null}
        </div>
      </Dialog>
    ) : null}
  </div>;
}
