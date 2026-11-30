import { CalendarOff, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import { ApiError } from "../../api/client";
import type {
  Appointment,
  CreateDoctorScheduleBlockRequest,
} from "../../api/types";
import {
  buildBlockPeriodOptions,
  countOpenAppointmentsInRange,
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

/**
 * Bloqueio de uma data: o dia inteiro, manhã ou tarde (com o horário da grade do médico) ou um
 * horário livre. Nada vem marcado, para o aviso de consultas aparecer só quando alguém decide
 * bloquear.
 */
export function BlockDayForm({
  doctorId,
  date,
  dayAppointments,
  timeZone,
  onBlocked,
}: {
  doctorId: string;
  /** yyyy-MM-dd */
  date: string;
  /** Consultas do médico na data, para avisar quem fica dentro do bloqueio. */
  dayAppointments: Appointment[];
  timeZone: string;
  onBlocked(): void;
}) {
  const periodName = useId();
  const { schedule, addBlock } = useDoctorBlocks(doctorId);
  const [reason, setReason] = useState("");
  const [choice, setChoice] = useState<BlockPeriodChoice | null>(null);
  const [customRange, setCustomRange] = useState<TimeRange>({ start: "", end: "" });
  const [customError, setCustomError] = useState<string | null>(null);

  const options = buildBlockPeriodOptions({
    date,
    intervals: schedule.data?.intervals ?? [],
    blocks: schedule.data?.blocks ?? [],
  });
  const selected =
    options.find((option) => option.value === choice && !option.disabled) ?? null;
  const selectedRange =
    selected?.value === "custom"
      ? validateCustomRange(customRange)
        ? undefined
        : customRange
      : selected?.range;
  const affectedAppointments =
    selected && selectedRange !== undefined
      ? countOpenAppointmentsInRange({
          appointments: dayAppointments,
          range: selectedRange,
          timeZone,
        })
      : 0;

  function submit() {
    if (!selected) return;
    const payload: CreateDoctorScheduleBlockRequest = {
      date,
      reason: reason.trim() || null,
    };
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
      <fieldset className={styles.periods}>
        <legend className="srOnly">O que bloquear</legend>
        {options.map((option) => (
          <label
            key={option.value}
            className={styles.periodOption}
            data-disabled={option.disabled || undefined}
          >
            <input
              type="radio"
              name={periodName}
              value={option.value}
              checked={selected?.value === option.value}
              disabled={option.disabled}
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
        ))}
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
      {addBlock.isError ? (
        <p className={styles.error} role="alert">
          {addBlock.error instanceof ApiError
            ? addBlock.error.message
            : "Não foi possível bloquear a data."}
        </p>
      ) : null}

      <button
        type="submit"
        className={styles.submit}
        disabled={addBlock.isPending || !selected}
      >
        <CalendarOff size={16} aria-hidden="true" />
        {addBlock.isPending
          ? "Bloqueando…"
          : selected
            ? submitLabels[selected.value]
            : "Escolha o que bloquear"}
      </button>
    </form>
  );
}
