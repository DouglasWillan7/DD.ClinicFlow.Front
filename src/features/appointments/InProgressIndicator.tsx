import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowRight, ChevronDown, ChevronRight, TriangleAlert, Video } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { Appointment, Member } from "../../api/types";
import { Link, useLocation } from "../../app/navigation";
import { useAuth } from "../../auth/AuthProvider";
import { can } from "../../auth/permissions";
import { useClinicTimeZone } from "../clinic/clinicTimeZone";
import { getDoctorName } from "./agendaDoctors";
import {
  agendaPathFor,
  elapsedMs,
  formatElapsedAgo,
  formatElapsedClock,
  formatOpenSince,
  inProgressKey,
  isForgotten,
} from "./inProgress";
import styles from "./InProgressIndicator.module.css";

const consultationPath = (appointmentId: string) => `/app/consultas/${appointmentId}`;

/** Iniciais de uma pessoa, sem o tratamento ("Dra. Helena Costa" vira "HC"). */
function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((part) => part && !/^dra?\.?$/i.test(part))
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

/** O relógio só anda enquanto há atendimento aberto na tela. */
function useNow(ticking: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [ticking]);
  return now;
}

/**
 * Atendimentos em andamento, na barra superior de todas as telas. Para o médico é a volta ao
 * atendimento que ele deixou aberto; para secretaria e enfermagem, quem está com paciente agora.
 * A lista vem pronta da API, que já limita o médico aos próprios atendimentos.
 */
export function InProgressIndicator() {
  const { session, request } = useAuth();
  const { pathname } = useLocation();
  const timeZone = useClinicTimeZone();
  const enabled = can(session, "ViewSchedule");
  const attends = can(session, "WriteClinicalRecord");
  const open = useQuery({
    queryKey: inProgressKey,
    queryFn: () => request<Appointment[]>("/appointments/in-progress"),
    enabled,
    // O aviso em tempo real (`appointmentChanged`) é o caminho normal; isto cobre a conexão caída.
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const members = useQuery({
    queryKey: ["clinic", "members"],
    queryFn: () => request<Member[]>(`/clinics/${session?.clinicId}/members/summary`),
    enabled: enabled && !attends,
  });
  const now = useNow((open.data?.length ?? 0) > 0);

  if (!open.data) return null;

  if (attends) {
    // Na tela do próprio atendimento o contador já está no cabeçalho.
    const elsewhere = open.data.filter((item) => pathname !== consultationPath(item.id));
    if (elsewhere.length === 0) return null;
    return <DoctorIndicator open={elsewhere} now={now} timeZone={timeZone} />;
  }

  const doctorNames = new Map((members.data ?? []).map((member) => [member.userId, getDoctorName(member)]));
  return <TeamIndicator open={open.data} doctorNames={doctorNames} now={now} timeZone={timeZone} />;
}

interface IndicatorProps {
  open: Appointment[];
  now: number;
  timeZone: string;
}

function DoctorIndicator({ open, now, timeZone }: IndicatorProps) {
  if (open.length === 1) {
    const [current] = open;
    const forgotten = isForgotten(current, now);
    return (
      <div className={styles.wrap}>
        <Link
          to={consultationPath(current.id)}
          className={clsx(styles.chip, forgotten && styles.forgotten)}
        >
          <span className={styles.pulse} aria-hidden="true" />
          <span className={styles.copy}>
            <strong>{current.patientName}</strong>
            <small>
              {forgotten ? (
                `Atendimento aberto desde ${formatOpenSince(current, now, timeZone)}`
              ) : (
                <>Em atendimento · <time>{formatElapsedClock(elapsedMs(current, now))}</time></>
              )}
            </small>
          </span>
          <span className={styles.compact} aria-hidden="true">
            {forgotten ? <TriangleAlert size={16} /> : formatElapsedClock(elapsedMs(current, now))}
          </span>
          <span className={styles.go}>
            <span>Voltar ao atendimento</span>
            <ArrowRight size={16} aria-hidden="true" />
          </span>
        </Link>
      </div>
    );
  }

  const oldest = open[0];
  const anyForgotten = open.some((item) => isForgotten(item, now));
  return (
    <IndicatorMenu
      forgotten={anyForgotten}
      title="Voltar ao atendimento"
      summary={
        <>
          <strong>{open.length} atendimentos em andamento</strong>
          <small>
            {anyForgotten
              ? `Um deles aberto desde ${formatOpenSince(oldest, now, timeZone)}`
              : "Escolha para voltar"}
          </small>
        </>
      }
      compact={open.length}
    >
      {(close) => (
        <ul>
          {open.map((item) => {
            const forgotten = isForgotten(item, now);
            return (
              <li key={item.id}>
                <Link
                  to={consultationPath(item.id)}
                  className={clsx(styles.entry, forgotten && styles.entryForgotten)}
                  onClick={close}
                >
                  <span className={styles.entryAvatar} aria-hidden="true">{initials(item.patientName)}</span>
                  <span className={styles.entryCopy}>
                    <strong>{item.patientName}</strong>
                    <small>
                      {forgotten ? (
                        <><TriangleAlert size={14} aria-hidden="true" />Aberto desde {formatOpenSince(item, now, timeZone)}</>
                      ) : (
                        <>Em atendimento · <time>{formatElapsedClock(elapsedMs(item, now))}</time></>
                      )}
                    </small>
                  </span>
                  <ChevronRight className={styles.entryGo} size={16} aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </IndicatorMenu>
  );
}

function TeamIndicator({
  open,
  doctorNames,
  now,
  timeZone,
}: IndicatorProps & { doctorNames: Map<string, string> }) {
  // Um médico com dois atendimentos abertos conta uma vez; a lista mostra os dois.
  const busy = new Set(open.map((item) => item.doctorUserId)).size;
  return (
    <IndicatorMenu
      idle={busy === 0}
      title="Em atendimento agora"
      summary={
        <strong>
          {busy === 0
            ? "Ninguém em atendimento"
            : busy === 1
              ? "1 médico em atendimento"
              : `${busy} médicos em atendimento`}
        </strong>
      }
      compact={busy}
    >
      {(close) =>
        open.length === 0 ? (
          <p className={styles.empty}>Nenhum médico em atendimento agora.</p>
        ) : (
          <ul>
            {open.map((item) => {
              const forgotten = isForgotten(item, now);
              const doctorName = doctorNames.get(item.doctorUserId) ?? "Médico";
              return (
                <li key={item.id}>
                  <Link
                    to={agendaPathFor(item, now, timeZone)}
                    className={clsx(styles.entry, forgotten && styles.entryForgotten)}
                    onClick={close}
                  >
                    <span className={styles.entryAvatar} aria-hidden="true">{initials(doctorName)}</span>
                    <span className={styles.entryCopy}>
                      <strong>{doctorName}</strong>
                      <small>
                        {item.type === "Teleconsultation" ? <Video size={14} aria-label="Teleconsulta" /> : null}
                        <span>com {item.patientName}</span>
                        <span className={styles.separator} aria-hidden="true">·</span>
                        {forgotten ? (
                          <span className={styles.since}>
                            <TriangleAlert size={14} aria-hidden="true" />
                            aberto desde {formatOpenSince(item, now, timeZone)}
                          </span>
                        ) : (
                          <span>{formatElapsedAgo(elapsedMs(item, now))}</span>
                        )}
                      </small>
                    </span>
                    <ChevronRight className={styles.entryGo} size={16} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )
      }
    </IndicatorMenu>
  );
}

/** Botão da barra superior com a lista suspensa: Esc e clique fora fecham, como no menu da conta. */
function IndicatorMenu({
  title,
  summary,
  compact,
  forgotten = false,
  idle = false,
  children,
}: {
  title: string;
  summary: ReactNode;
  /** O que sobra do resumo no celular, onde só cabe um número. */
  compact: number;
  forgotten?: boolean;
  idle?: boolean;
  children(close: () => void): ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const titleId = useId();

  useEffect(() => {
    if (!menuOpen) return;

    function closeOnOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && wrapRef.current?.contains(event.target)) return;
      setMenuOpen(false);
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setMenuOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={clsx(styles.chip, forgotten && styles.forgotten, idle && styles.idle)}
        aria-expanded={menuOpen}
        aria-controls={menuId}
        onClick={() => setMenuOpen((value) => !value)}
      >
        <span className={styles.pulse} aria-hidden="true" />
        <span className={styles.copy}>{summary}</span>
        <span className={styles.compact} aria-hidden="true">{compact}</span>
        <ChevronDown
          className={clsx(styles.chevron, menuOpen && styles.chevronOpen)}
          size={17}
          aria-hidden="true"
        />
      </button>
      {menuOpen ? (
        <div id={menuId} className={styles.menu} role="group" aria-labelledby={titleId}>
          <p id={titleId} className={styles.menuTitle}>{title}</p>
          {children(() => setMenuOpen(false))}
        </div>
      ) : null}
    </div>
  );
}
