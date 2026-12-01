import { useQuery } from "@tanstack/react-query";
import { fromZonedTime } from "date-fns-tz";
import { CalendarOff, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import { ApiError } from "../../api/client";
import type {
  Appointment,
  CreateDoctorScheduleBlockRequest,
} from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import {
  buildBlockPeriodOptions,
  countOpenAppointmentsInRange,
  countOpenAppointmentsOnDates,
  formatDateOnly,
  nextDateOnly,
  planBlockRange,
  validateBlockRange,
  validateCustomRange,
  type BlockPeriodChoice,
  type TimeRange,
} from "./blockPeriods";
import styles from "./BlockDayForm.module.css";
import { useDoctorBlocks } from "./useDoctorBlocks";

function appointmentsWarning(count: number, fullDay: boolean) {
  const where = fullDay ? "neste dia" : "neste período";
  return count === 1
    ? `1 consulta marcada ${where} continua na agenda. Remarque ou cancele com o paciente.`
    : `${count} consultas marcadas ${where} continuam na agenda. Remarque ou cancele com os pacientes.`;
}

const submitLabels: Record<BlockPeriodChoice, string> = {
  fullDay: "Bloquear dia",
  morning: "Bloquear manhã",
  afternoon: "Bloquear tarde",
  custom: "Bloquear horário",
};

function skippedNote(skipped: number) {
  if (skipped === 0) return "";
  return skipped === 1
    ? " 1 dia já tem bloqueio e fica como está."
    : ` ${skipped} dias já têm bloqueio e ficam como estão.`;
}

/**
 * Bloqueio a partir de uma data: o dia inteiro, manhã ou tarde (com o horário da grade do
 * médico) ou um horário livre; com "Até", todos os dias até a data final, por inteiro (férias,
 * congresso). Nada vem marcado, para o aviso de consultas aparecer só quando alguém decide
 * bloquear.
 *
 * Na Agenda a data é o dia aberto e as consultas dele já estão carregadas. Na aba
 * Disponibilidade não há dia selecionado: a data vira o campo "Dia" (`onDateChange`) e o
 * formulário busca as consultas que precisa para o aviso.
 */
export function BlockDayForm({
  doctorId,
  date,
  dayAppointments,
  timeZone,
  minDate,
  onDateChange,
  onBlocked,
}: {
  doctorId: string;
  /** yyyy-MM-dd; vazio enquanto o campo "Dia" não foi preenchido. */
  date: string;
  /**
   * Consultas do médico na data, para avisar quem fica dentro do bloqueio. Sem elas (e sempre
   * que o bloqueio passa de um dia) o formulário consulta a agenda do período.
   */
  dayAppointments?: Appointment[];
  timeZone: string;
  /** Menor data aceita no campo "Dia" (hoje, no fuso da clínica). */
  minDate?: string;
  /** Com ele, a data é editável: o formulário mostra o campo "Dia". */
  onDateChange?(date: string): void;
  onBlocked(): void;
}) {
  const periodName = useId();
  const { request } = useAuth();
  const { schedule, addBlock, addBlockRange } = useDoctorBlocks(doctorId);
  const [reason, setReason] = useState("");
  const [choice, setChoice] = useState<BlockPeriodChoice | null>(null);
  const [customRange, setCustomRange] = useState<TimeRange>({ start: "", end: "" });
  const [customError, setCustomError] = useState<string | null>(null);
  const [until, setUntil] = useState("");

  const blocks = schedule.data?.blocks ?? [];
  const options = buildBlockPeriodOptions({
    date,
    intervals: schedule.data?.intervals ?? [],
    blocks,
  });

  // Vários dias: a escolha é sempre o dia inteiro (a grade de cada dia pode ser diferente).
  const multi = until !== "";
  const rangeProblem = multi ? validateBlockRange(date, until) : null;
  const plan = multi && !rangeProblem ? planBlockRange({ date, until, blocks }) : null;

  // Só o campo "Dia" deixa escolher uma data que a Agenda nunca ofereceria para bloquear.
  const hasSchedule = options.some(
    (option) => option.value === "morning" || option.value === "afternoon",
  );
  const dayFullyBlocked = options.some(
    (option) => option.value === "custom" && option.disabled,
  );
  const dayProblem = !onDateChange
    ? null
    : !date
      ? "Informe o dia do bloqueio."
      : minDate && date < minDate
        ? "O dia do bloqueio não pode ser anterior a hoje."
        : multi || !schedule.data
          ? null
          : !hasSchedule
            ? "Não há atendimento neste dia. Para bloquear vários dias, preencha a data final."
            : dayFullyBlocked
              ? "Este dia já está bloqueado por inteiro."
              : null;

  const selected = multi
    ? null
    : (options.find((option) => option.value === choice && !option.disabled) ?? null);
  const selectedRange =
    selected?.value === "custom"
      ? validateCustomRange(customRange)
        ? undefined
        : customRange
      : selected?.range;

  // As consultas do aviso: as do dia vêm prontas da Agenda; fora dela, ou além de um dia, o
  // formulário pergunta à API só pelo trecho que vai ser bloqueado.
  const lastDate = plan ? until : date;
  const loadAppointments =
    Boolean(date) && !dayProblem && !rangeProblem && (multi || dayAppointments === undefined);
  const rangeAppointments = useQuery({
    queryKey: ["appointments", "block-range", doctorId, date, lastDate, timeZone],
    enabled: loadAppointments,
    queryFn: () => {
      // Do início do primeiro dia ao início do dia seguinte ao último, no fuso da clínica.
      const from = fromZonedTime(`${date}T00:00:00`, timeZone).toISOString();
      const to = fromZonedTime(`${nextDateOnly(lastDate)}T00:00:00`, timeZone).toISOString();
      return request<Appointment[]>(
        `/appointments?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&doctorId=${encodeURIComponent(doctorId)}`,
      );
    },
  });
  const loadedAppointments = (rangeAppointments.data ?? []).filter(
    (appointment) => appointment.doctorUserId === doctorId,
  );
  const affectedAppointments = plan
    ? countOpenAppointmentsOnDates({
        appointments: loadedAppointments,
        dates: plan.dates,
        timeZone,
      })
    : selected && selectedRange !== undefined
      ? countOpenAppointmentsInRange({
          appointments: dayAppointments ?? loadedAppointments,
          range: selectedRange,
          timeZone,
        })
      : 0;

  const pending = addBlock.isPending || addBlockRange.isPending;
  const submitError = addBlock.error ?? addBlockRange.error;
  const canSubmit =
    !pending && !dayProblem && (multi ? Boolean(plan && plan.dates.length > 0) : Boolean(selected));
  const submitLabel = pending
    ? "Bloqueando…"
    : multi
      ? plan
        ? plan.dates.length === 0
          ? "Período já bloqueado"
          : plan.dates.length === 1
            ? "Bloquear 1 dia"
            : `Bloquear ${plan.dates.length} dias`
        : "Bloquear período"
      : selected
        ? submitLabels[selected.value]
        : "Escolha o que bloquear";

  function submit() {
    if (!canSubmit) return;
    const trimmedReason = reason.trim() || null;
    if (multi) {
      addBlockRange.mutate(
        { fromDate: date, untilDate: until, reason: trimmedReason },
        { onSuccess: onBlocked },
      );
      return;
    }
    if (!selected) return;
    const payload: CreateDoctorScheduleBlockRequest = { date, reason: trimmedReason };
    if (selected.value === "custom") {
      const problem = validateCustomRange(customRange);
      setCustomError(problem);
      if (problem) return;
      payload.startLocal = customRange.start;
      payload.endLocal = customRange.end;
    } else if (selected.range) {
      payload.startLocal = selected.range.start;
      payload.endLocal = selected.range.end;
    }
    addBlock.mutate(payload, { onSuccess: onBlocked });
  }

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {onDateChange ? (
        <label className={styles.field}>
          <span>Dia</span>
          <input
            type="date"
            value={date}
            min={minDate}
            aria-invalid={dayProblem ? true : undefined}
            onChange={(event) => {
              onDateChange(event.target.value);
              setCustomError(null);
              addBlock.reset();
              addBlockRange.reset();
            }}
          />
        </label>
      ) : null}
      {dayProblem ? (
        <p className={styles.error} role="alert">
          {dayProblem}
        </p>
      ) : null}

      <fieldset className={styles.periods}>
        <legend className="srOnly">O que bloquear</legend>
        {options.map((option) => {
          // Com data final só o dia inteiro vale; os turnos ficam à vista, mas travados.
          const disabled = multi ? option.value !== "fullDay" : option.disabled;
          return (
            <label
              key={option.value}
              className={styles.periodOption}
              data-disabled={disabled || undefined}
            >
              <input
                type="radio"
                name={periodName}
                value={option.value}
                checked={multi ? option.value === "fullDay" : selected?.value === option.value}
                disabled={disabled}
                onChange={() => {
                  setChoice(option.value);
                  setCustomError(null);
                }}
              />
              <span>
                <strong>{option.label}</strong>
                <small>{option.hint}</small>
              </span>
            </label>
          );
        })}
      </fieldset>

      {selected?.value === "custom" ? (
        <div className={styles.customRange}>
          <label className={styles.field}>
            <span>Das</span>
            <input
              type="time"
              step={300}
              value={customRange.start}
              aria-invalid={customError ? true : undefined}
              onChange={(event) => {
                setCustomRange((range) => ({ ...range, start: event.target.value }));
                setCustomError(null);
              }}
            />
          </label>
          <label className={styles.field}>
            <span>Às</span>
            <input
              type="time"
              step={300}
              value={customRange.end}
              aria-invalid={customError ? true : undefined}
              onChange={(event) => {
                setCustomRange((range) => ({ ...range, end: event.target.value }));
                setCustomError(null);
              }}
            />
          </label>
        </div>
      ) : null}
      {customError ? (
        <p className={styles.error} role="alert">
          {customError}
        </p>
      ) : null}

      <label className={styles.field}>
        <span>Até (opcional)</span>
        <input
          type="date"
          value={until}
          min={date ? nextDateOnly(date) : undefined}
          aria-invalid={rangeProblem ? true : undefined}
          // O popover leva o foco direto para cá em "Bloquear vários dias…".
          data-block-until=""
          onChange={(event) => {
            setUntil(event.target.value);
            addBlock.reset();
            addBlockRange.reset();
          }}
        />
      </label>
      {rangeProblem ? (
        <p className={styles.error} role="alert">
          {rangeProblem}
        </p>
      ) : null}
      {plan ? (
        <p className={styles.rangeNote} role="status">
          De {formatDateOnly(date)} a {formatDateOnly(until)}, com os dias inteiros.
          {skippedNote(plan.skipped)}
        </p>
      ) : null}

      <label className={styles.field}>
        <span>Motivo (opcional)</span>
        <input
          type="text"
          value={reason}
          maxLength={240}
          placeholder="Ex.: congresso, férias"
          onChange={(event) => setReason(event.target.value)}
        />
      </label>

      {affectedAppointments > 0 ? (
        <p className={styles.warning} role="status">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>
            {appointmentsWarning(affectedAppointments, selected?.value === "fullDay")}
          </span>
        </p>
      ) : null}
      {loadAppointments && rangeAppointments.isError ? (
        <p className={styles.rangeNote} role="status">
          Não foi possível conferir se há consultas marcadas neste período.
        </p>
      ) : null}
      {submitError ? (
        <p className={styles.error} role="alert">
          {submitError instanceof ApiError
            ? submitError.message
            : "Não foi possível bloquear a data."}
        </p>
      ) : null}

      <button type="submit" className={styles.submit} disabled={!canSubmit}>
        <CalendarOff size={16} aria-hidden="true" />
        {submitLabel}
      </button>
    </form>
  );
}
