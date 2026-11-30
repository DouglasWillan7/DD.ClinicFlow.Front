import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarOff, TriangleAlert, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { ApiError } from "../../api/client";
import type {
  Appointment,
  CreateDoctorScheduleBlockRequest,
  DoctorSchedule,
  DoctorScheduleBlock,
} from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import {
  buildBlockPeriodOptions,
  countOpenAppointmentsInRange,
  formatBlockPeriod,
  isFullDayBlock,
  validateCustomRange,
  type BlockPeriodChoice,
  type TimeRange,
} from "./blockPeriods";
import styles from "./DoctorBlocksCard.module.css";

function formatBlockDate(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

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
 * Ausências do médico — folga, congresso, férias, uma tarde livre. Vive na agenda porque é
 * exceção do dia a dia, não configuração de cadastro: bloqueia o dia aberto no calendário,
 * inteiro ou só um período.
 */
export function DoctorBlocksCard({
  doctorId,
  doctorName,
  selectedDate,
  dayAppointments,
  timeZone,
  canEdit,
}: {
  doctorId: string;
  doctorName: string;
  /** Data em foco no calendário, em yyyy-MM-dd. */
  selectedDate: string;
  /** Consultas do médico no dia em foco, para avisar quem fica dentro do bloqueio. */
  dayAppointments: Appointment[];
  timeZone: string;
  canEdit: boolean;
}) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const periodName = useId();
  const [reason, setReason] = useState("");
  // Começa sem nada marcado e a escolha vale só para o dia em que foi feita: o aviso de
  // consultas no período aparece quando alguém decide bloquear, não em todo dia com agenda.
  const [choice, setChoice] = useState<{
    date: string;
    value: BlockPeriodChoice | null;
  }>({ date: selectedDate, value: null });
  const [customRange, setCustomRange] = useState<TimeRange>({ start: "", end: "" });
  const [customError, setCustomError] = useState<string | null>(null);
  const scheduleKey = ["doctor-schedule", doctorId] as const;

  const schedule = useQuery({
    queryKey: scheduleKey,
    queryFn: () => request<DoctorSchedule>(`/doctors/${doctorId}/schedule`),
  });

  async function refreshAgenda() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: scheduleKey }),
      // Calendário e horários do dia leem ["availability", médico, mês | dia]: sem isso o
      // bloqueio só aparecia depois de recarregar a página.
      queryClient.invalidateQueries({ queryKey: ["availability", doctorId] }),
    ]);
  }

  const blocks = schedule.data?.blocks ?? [];
  const options = buildBlockPeriodOptions({
    date: selectedDate,
    intervals: schedule.data?.intervals ?? [],
    blocks,
  });
  // Sem troca automática: se a opção ficou indisponível (o período acabou de ser bloqueado),
  // nada fica marcado e o botão espera uma escolha, para um segundo clique não bloquear outro
  // turno por engano.
  const choiceValue = choice.date === selectedDate ? choice.value : null;
  const selected =
    options.find((option) => option.value === choiceValue && !option.disabled) ?? null;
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
  const dayBlocks = blocks.filter((block) => block.date === selectedDate);
  const fullDayBlock = dayBlocks.find(isFullDayBlock);

  const addBlock = useMutation({
    mutationFn: (payload: CreateDoctorScheduleBlockRequest) =>
      request<DoctorScheduleBlock>(`/doctors/${doctorId}/schedule/blocks`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: async () => {
      setReason("");
      setChoice({ date: selectedDate, value: null });
      setCustomRange({ start: "", end: "" });
      await refreshAgenda();
    },
  });

  const removeBlock = useMutation({
    mutationFn: (block: DoctorScheduleBlock) =>
      request<void>(`/doctors/${doctorId}/schedule/blocks/${block.id}`, {
        method: "DELETE",
      }),
    onSuccess: refreshAgenda,
  });

  function submit() {
    if (!selected) return;
    const payload: CreateDoctorScheduleBlockRequest = {
      date: selectedDate,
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
    addBlock.mutate(payload);
  }

  return (
    <section className={styles.card} aria-labelledby="agenda-blocks-title">
      <h2 id="agenda-blocks-title" className={styles.title}>
        Ausências
      </h2>

      {canEdit ? (
        fullDayBlock ? (
          <p className={styles.blockedNotice}>
            <CalendarOff size={16} aria-hidden="true" />
            <span>
              {formatBlockDate(selectedDate)} está bloqueado
              {fullDayBlock.reason ? ` · ${fullDayBlock.reason}` : ""}.
            </span>
          </p>
        ) : (
          <form
            className={styles.form}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <fieldset className={styles.periods}>
              <legend className={styles.legend}>
                Bloquear {formatBlockDate(selectedDate)}
              </legend>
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
                      setChoice({ date: selectedDate, value: option.value });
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
            {affectedAppointments > 0 ? (
              <p className={styles.warning} role="status">
                <TriangleAlert size={16} aria-hidden="true" />
                <span>
                  {appointmentsWarning(affectedAppointments, selected?.value === "fullDay")}
                </span>
              </p>
            ) : null}

            <div className={styles.field}>
              <input
                type="text"
                value={reason}
                maxLength={240}
                aria-label="Motivo do bloqueio"
                placeholder="Motivo (opcional)"
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
            <button
              type="submit"
              className={styles.blockAction}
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
        )
      ) : null}

      {addBlock.isError ? (
        <p className={styles.error} role="alert">
          {errorMessage(addBlock.error, "Não foi possível bloquear a data.")}
        </p>
      ) : null}
      {removeBlock.isError ? (
        <p className={styles.error} role="alert">
          {errorMessage(removeBlock.error, "Não foi possível remover o bloqueio.")}
        </p>
      ) : null}

      {blocks.length > 0 ? (
        <ul className={styles.list}>
          {blocks.map((block) => {
            const formatted = formatBlockDate(block.date);
            const period = formatBlockPeriod(block);
            return (
              <li key={block.id}>
                <span className={styles.blockInfo}>
                  <span className={styles.blockWhen}>
                    <time dateTime={block.date}>{formatted}</time> · {period}
                  </span>
                  <small>{block.reason ?? "Sem motivo informado"}</small>
                </span>
                {canEdit ? (
                  <button
                    type="button"
                    className={styles.removeAction}
                    aria-label={`Remover bloqueio de ${formatted} (${period.toLocaleLowerCase("pt-BR")}) de ${doctorName}`}
                    disabled={removeBlock.isPending}
                    onClick={() => removeBlock.mutate(block)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.empty}>Nenhuma data futura bloqueada.</p>
      )}
    </section>
  );
}
