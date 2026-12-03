import { formatInTimeZone } from "date-fns-tz";
import type { Appointment } from "../../api/types";

/** Atendimentos abertos agora: os do médico logado ou, para a equipe, os de toda a clínica. */
export const inProgressKey = ["appointments", "in-progress"] as const;

/**
 * Passado esse tempo o atendimento provavelmente foi esquecido aberto. A tela só avisa: nada é
 * encerrado sozinho, porque só o médico sabe se a consulta acabou.
 */
export const forgottenAfterMs = 3 * 60 * 60 * 1000;

function startedAtMs(appointment: Appointment) {
  return new Date(appointment.actualStartUtc ?? appointment.startUtc).getTime();
}

export function elapsedMs(appointment: Appointment, now: number) {
  return Math.max(0, now - startedAtMs(appointment));
}

export function isForgotten(appointment: Appointment, now: number) {
  return elapsedMs(appointment, now) > forgottenAfterMs;
}

const two = (value: number) => String(value).padStart(2, "0");

/** Relógio do atendimento: `mm:ss`, com as horas quando passa de 59:59. */
export function formatElapsedClock(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const rest = `${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}

/** Há quanto tempo, para quem só precisa da ordem de grandeza ("há 12 min"). */
export function formatElapsedAgo(milliseconds: number) {
  const minutes = Math.max(0, Math.floor(milliseconds / 60_000));
  if (minutes < 1) return "agora mesmo";
  if (minutes < 60) return `há ${minutes} min`;
  return `há ${Math.floor(minutes / 60)} h ${two(minutes % 60)} min`;
}

/** Quando o atendimento foi aberto, no fuso da clínica: "16:40", "ontem, 16:40" ou "28/11, 16:40". */
export function formatOpenSince(appointment: Appointment, now: number, timeZone: string) {
  const started = startedAtMs(appointment);
  const day = (instant: number) => formatInTimeZone(instant, timeZone, "yyyy-MM-dd");
  const time = formatInTimeZone(started, timeZone, "HH:mm");
  if (day(started) === day(now)) return time;
  if (day(started) === day(now - 24 * 60 * 60 * 1000)) return `ontem, ${time}`;
  return `${formatInTimeZone(started, timeZone, "dd/MM")}, ${time}`;
}

/** Agenda do médico no dia em que a consulta foi marcada (a data só vai na URL fora de hoje). */
export function agendaPathFor(appointment: Appointment, now: number, timeZone: string) {
  const day = formatInTimeZone(new Date(appointment.startUtc), timeZone, "yyyy-MM-dd");
  const today = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  return `/app/agenda?doctorId=${appointment.doctorUserId}${day === today ? "" : `&date=${day}`}`;
}
