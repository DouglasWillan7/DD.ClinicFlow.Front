import { keepPreviousData, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { formatInTimeZone } from "date-fns-tz";
import { ArrowDown, ArrowUp, Banknote, CircleAlert, Minus, Wallet } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ApiError } from "../../api/client";
import type { HealthcarePlan, IndicatorsResponse, Member } from "../../api/types";
import { useSearchParams } from "../../app/navigation";
import { useAuth } from "../../auth/AuthProvider";
import { indicatorsScope } from "../../auth/permissions";
import { Button } from "../../components/Button";
import { ContextBar } from "../../components/ContextBar";
import { EmptyState, ErrorBlock, InlineError, LoadingBlock } from "../../components/Feedback";
import { Field } from "../../components/Field";
import { FilterChips } from "../../components/FilterChips";
import { StatusBadge } from "../../components/StatusBadge";
import { getDoctorName, listDoctors } from "../appointments/agendaDoctors";
import { useClinicTimeZone } from "../clinic/clinicTimeZone";
import {
  clinicMembersSummaryKey,
  healthcarePlanCatalogKey,
} from "../clinic/healthcarePlanQueries";
import { ColumnChart } from "./ColumnChart";
import { ConsultationFeesDialog, type FeeDoctorOption } from "./ConsultationFeesDialog";
import {
  averageTicket,
  buildIndicatorsPath,
  defaultPeriod,
  describeDelta,
  formatCompact,
  formatInteger,
  formatMinutes,
  formatMoney,
  formatRange,
  formatShare,
  hasRevenueData,
  highlightedMonths,
  isPeriodPreset,
  monthLongLabel,
  monthShortLabel,
  originRows,
  type PeriodPreset,
  periodOptions,
  resolvePeriod,
  revenueOf,
} from "./indicators";
import styles from "./IndicatorsPage.module.css";

/** Valor do seletor para a clínica inteira (sem `doctorId` no pedido). */
const everyDoctor = "todos";

function consultations(count: number) {
  return `${formatInteger(count)} ${count === 1 ? "consulta" : "consultas"}`;
}

/** Variação contra o período de comparação: sinal, seta e cor dizem a direção juntos. */
function DeltaNote({
  current,
  previous,
  goodWhenUp,
  format,
  label,
}: {
  current: number;
  previous: number | undefined;
  /** Mais pacientes é bom; mais faltas, não. */
  goodWhenUp: boolean;
  format(value: number): string;
  label: string;
}) {
  if (previous === undefined) return null;
  const delta = describeDelta(current, previous);
  if (delta.direction === "same") {
    return (
      <span className={styles.delta}>
        <Minus size={12} aria-hidden="true" />
        Sem variação {label}
      </span>
    );
  }
  const up = delta.direction === "up";
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span className={clsx(styles.delta, up === goodWhenUp ? styles.good : styles.bad)}>
      <Icon size={12} aria-hidden="true" />
      {up ? "+" : "−"}
      {format(delta.amount)} {label}
    </span>
  );
}

function Tile({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className={styles.tile}>
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong>
        {children}
      </dd>
    </div>
  );
}

function MeterRow({ label, value, total }: { label: string; value: number; total: number }) {
  return (
    <li className={styles.meterRow}>
      <span>{label}</span>
      <strong>{formatInteger(value)}</strong>
      <small>{formatShare(value, total)}</small>
      <span className={styles.meter} aria-hidden="true">
        <span style={{ width: `${total > 0 ? (value / total) * 100 : 0}%` }} />
      </span>
    </li>
  );
}

/**
 * Indicadores de atendimento e de faturamento. O médico vê os próprios números; a
 * administração vê a clínica e cada médico. A API é quem decide o alcance.
 */
export function IndicatorsPage() {
  const { request, session } = useAuth();
  const [params, setParams] = useSearchParams();
  const timeZone = useClinicTimeZone();
  const scope = indicatorsScope(session);
  const [feesOpen, setFeesOpen] = useState(false);

  const today = formatInTimeZone(new Date(), timeZone, "yyyy-MM-dd");
  const requestedPeriod = params.get("periodo");
  const preset: PeriodPreset = isPeriodPreset(requestedPeriod) ? requestedPeriod : defaultPeriod;
  const period = resolvePeriod(preset, today, { from: params.get("de"), to: params.get("ate") });

  const members = useQuery({
    queryKey: clinicMembersSummaryKey,
    enabled: scope === "clinic",
    queryFn: () => request<Member[]>(`/clinics/${session?.clinicId}/members/summary`),
  });
  const doctors = listDoctors(members.data ?? []);

  // Quem atende abre nos próprios números, mesmo administrando; a administração
  // sem agenda própria abre na clínica inteira.
  const ownDoctorId = session?.clinicRole === "Doctor" ? session.userId : undefined;
  const requestedDoctor = params.get("medico");
  const selectedDoctor =
    scope === "own"
      ? (ownDoctorId ?? everyDoctor)
      : requestedDoctor === everyDoctor || doctors.some((doctor) => doctor.userId === requestedDoctor)
        ? requestedDoctor!
        : (ownDoctorId ?? everyDoctor);
  const doctorId = selectedDoctor === everyDoctor ? undefined : selectedDoctor;
  // O médico pedido na URL só é confirmado contra a lista da clínica.
  const doctorResolved = scope !== "clinic" || !members.isLoading;

  const indicators = useQuery({
    queryKey: [
      "indicators",
      period.ok ? period.range : null,
      period.ok ? period.compare : null,
      doctorId ?? "clinic",
    ],
    enabled: period.ok && scope !== "none" && doctorResolved,
    placeholderData: keepPreviousData,
    queryFn: () => {
      if (!period.ok) throw new Error("Período inválido.");
      return request<IndicatorsResponse>(
        buildIndicatorsPath(period.range, period.compare, doctorId),
      );
    },
  });
  const catalog = useQuery({
    queryKey: healthcarePlanCatalogKey,
    queryFn: () => request<HealthcarePlan[]>("/healthcare-plans"),
  });

  if (scope === "none" || !session) return null;

  const doctorNames = new Map(doctors.map((doctor) => [doctor.userId, getDoctorName(doctor)]));
  const who =
    doctorId === undefined
      ? "Todos os médicos"
      : doctorId === session.userId
        ? "Seus atendimentos"
        : (doctorNames.get(doctorId) ?? "Médico selecionado");

  const ownOption: FeeDoctorOption[] = ownDoctorId
    ? [{ userId: ownDoctorId, userClinicId: session.userClinicId, name: session.name ?? "Você" }]
    : [];
  const clinicOptions = doctors.map((doctor) => ({
    userId: doctor.userId,
    userClinicId: doctor.userClinicId,
    name: getDoctorName(doctor),
  }));
  const feeDoctors = scope === "clinic" && clinicOptions.length ? clinicOptions : ownOption;

  function updateParams(change: (next: URLSearchParams) => void) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        change(next);
        return next;
      },
      { replace: true },
    );
  }

  function choosePeriod(next: PeriodPreset) {
    updateParams((search) => {
      if (next === defaultPeriod) search.delete("periodo");
      else search.set("periodo", next);
      if (next !== "personalizado") {
        search.delete("de");
        search.delete("ate");
      } else if (period.ok && (!search.get("de") || !search.get("ate"))) {
        // Começa do período que já estava na tela, em vez de dois campos vazios.
        search.set("de", period.range.from);
        search.set("ate", period.range.to);
      }
    });
  }

  function chooseDoctor(next: string) {
    updateParams((search) => search.set("medico", next));
  }

  const data = indicators.data;
  const current = data?.current;
  const previous = data?.previous ?? undefined;
  const compareLabel = period.ok ? period.compareLabel : "";

  const columns = data
    ? data.months.map((month, index) => ({
        label: monthShortLabel(month.month),
        name: monthLongLabel(month.month),
        highlighted: period.ok ? highlightedMonths(data.months, period.range)[index] : false,
      }))
    : [];
  const year = data?.months[0]?.month.slice(0, 4) ?? "";
  const booked = current ? current.completed + current.noShows + current.cancelled : 0;
  const revenue = current ? revenueOf(current) : 0;
  const ticket = current ? averageTicket(current) : null;
  const origins = data ? originRows(data.origins, catalog.data ?? []) : [];
  const showDoctors = scope === "clinic" && doctorId === undefined && (data?.doctors.length ?? 0) > 0;

  return (
    <div className={styles.page}>
      <ContextBar
        crumbs={[{ label: "Indicadores" }]}
        currentAs="h1"
        action={
          feeDoctors.length ? (
            <Button
              type="button"
              shape="pill"
              variant="secondary"
              onClick={() => setFeesOpen(true)}
            >
              <Banknote size={17} aria-hidden="true" />
              Valores da consulta
            </Button>
          ) : undefined
        }
      />

      <div className={styles.filters}>
        <FilterChips<PeriodPreset>
          label="Período"
          options={periodOptions}
          value={preset}
          onChange={choosePeriod}
        />
        {scope === "clinic" ? (
          <select
            className={styles.doctorSelect}
            aria-label="Médico"
            value={selectedDoctor}
            onChange={(event) => chooseDoctor(event.target.value)}
          >
            <option value={everyDoctor}>Todos os médicos</option>
            {doctors.map((doctor) => (
              <option key={doctor.userId} value={doctor.userId}>
                {getDoctorName(doctor)}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {preset === "personalizado" ? (
        <div className={styles.customRange}>
          <Field
            label="De"
            type="date"
            name="indicators-from"
            max={params.get("ate") ?? undefined}
            value={params.get("de") ?? ""}
            onChange={(event) => updateParams((search) => search.set("de", event.target.value))}
          />
          <Field
            label="Até"
            type="date"
            name="indicators-to"
            min={params.get("de") ?? undefined}
            value={params.get("ate") ?? ""}
            onChange={(event) => updateParams((search) => search.set("ate", event.target.value))}
          />
        </div>
      ) : null}

      {!period.ok ? (
        <InlineError>{period.message}</InlineError>
      ) : (
        <p className={styles.rangeNote}>
          {formatRange(period.range)} · {who}
        </p>
      )}

      {!period.ok ? null : indicators.isError && !data ? (
        <ErrorBlock
          message={
            indicators.error instanceof ApiError
              ? indicators.error.message
              : "Não foi possível carregar os indicadores."
          }
          retry={() => void indicators.refetch()}
        />
      ) : !data || !current ? (
        <LoadingBlock label="Calculando os indicadores…" />
      ) : (
        <div className={styles.panels} aria-busy={indicators.isFetching}>
          <section className={styles.panel} aria-labelledby="indicators-care-title">
            <h2 id="indicators-care-title">Atendimento</h2>
            <dl className={styles.tiles}>
              <Tile label="Pacientes atendidos" value={formatInteger(current.patientsAttended)}>
                <DeltaNote
                  current={current.patientsAttended}
                  previous={previous?.patientsAttended}
                  goodWhenUp
                  format={formatInteger}
                  label={compareLabel}
                />
                <small>Pacientes diferentes com consulta realizada</small>
              </Tile>
              <Tile label="Consultas realizadas" value={formatInteger(current.completed)}>
                <DeltaNote
                  current={current.completed}
                  previous={previous?.completed}
                  goodWhenUp
                  format={formatInteger}
                  label={compareLabel}
                />
              </Tile>
              <Tile label="Pacientes novos" value={formatInteger(current.newPatients)}>
                {current.patientsAttended > 0 ? (
                  <small>
                    {formatShare(current.newPatients, current.patientsAttended)} dos atendidos
                  </small>
                ) : null}
              </Tile>
              <Tile label="Faltas" value={formatInteger(current.noShows)}>
                <DeltaNote
                  current={current.noShows}
                  previous={previous?.noShows}
                  goodWhenUp={false}
                  format={formatInteger}
                  label={compareLabel}
                />
                {booked > 0 ? (
                  <small>{formatShare(current.noShows, booked)} das consultas marcadas</small>
                ) : null}
              </Tile>
            </dl>

            <div className={styles.chartRow}>
              <ColumnChart
                title="Pacientes atendidos por mês"
                description={`${year} · ${who}`}
                columns={columns}
                series={[
                  {
                    name: "Pacientes atendidos",
                    tone: "primary",
                    values: data.months.map((month) => month.patientsAttended),
                  },
                ]}
                format={formatInteger}
                formatAxis={formatInteger}
                integer
              />

              <div className={styles.breakdown}>
                <div>
                  <h3>Tipo de consulta</h3>
                  <ul className={styles.meterRows}>
                    <MeterRow label="Presencial" value={current.inPerson} total={current.completed} />
                    <MeterRow
                      label="Teleconsulta"
                      value={current.teleconsultation}
                      total={current.completed}
                    />
                  </ul>
                </div>
                <div>
                  <h3>Consultas marcadas</h3>
                  <ul className={styles.meterRows}>
                    <MeterRow label="Realizadas" value={current.completed} total={booked} />
                    <MeterRow label="Faltas" value={current.noShows} total={booked} />
                    <MeterRow label="Canceladas" value={current.cancelled} total={booked} />
                  </ul>
                </div>
                {current.averageDurationMinutes !== null || current.averageWaitMinutes !== null ? (
                  <div>
                    <h3>Tempos</h3>
                    <dl className={styles.times}>
                      {current.averageDurationMinutes !== null ? (
                        <div>
                          <dt>Duração média</dt>
                          <dd>{formatMinutes(current.averageDurationMinutes)}</dd>
                        </div>
                      ) : null}
                      {current.averageWaitMinutes !== null ? (
                        <div>
                          <dt>Espera após a chegada</dt>
                          <dd>
                            {formatMinutes(current.averageWaitMinutes)}
                            <small>do check-in ao início</small>
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="indicators-revenue-title">
            <h2 id="indicators-revenue-title">Faturamento</h2>
            {!hasRevenueData(current, data.months) ? (
              <EmptyState
                icon={Wallet}
                title="Defina o valor das consultas para ver o faturamento"
                description="O faturamento soma o valor de cada consulta realizada. Informe o valor da consulta particular e o que cada convênio paga."
                action={
                  feeDoctors.length ? (
                    <Button type="button" variant="secondary" onClick={() => setFeesOpen(true)}>
                      Definir valores
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <dl className={styles.tiles}>
                  <Tile label="Faturamento no período" value={formatMoney(revenue)}>
                    <DeltaNote
                      current={revenue}
                      previous={previous ? revenueOf(previous) : undefined}
                      goodWhenUp
                      format={formatMoney}
                      label={compareLabel}
                    />
                  </Tile>
                  <Tile label="Particular" value={formatMoney(current.privateRevenue)}>
                    <small>
                      {formatShare(current.privateRevenue, revenue)} do faturamento ·{" "}
                      {consultations(current.privateCompleted)}
                    </small>
                  </Tile>
                  <Tile label="Convênio" value={formatMoney(current.planRevenue)}>
                    <small>
                      {formatShare(current.planRevenue, revenue)} do faturamento ·{" "}
                      {consultations(current.planCompleted)}
                    </small>
                  </Tile>
                  <Tile
                    label="Valor médio por consulta"
                    value={ticket === null ? "—" : formatMoney(ticket)}
                  >
                    <small>Entre as consultas com valor</small>
                  </Tile>
                </dl>

                {revenue > 0 ? (
                  <div className={styles.splitBlock}>
                    <div
                      className={styles.split}
                      role="img"
                      aria-label={`Particular ${formatShare(current.privateRevenue, revenue)}, convênio ${formatShare(current.planRevenue, revenue)} do faturamento`}
                    >
                      {current.privateRevenue > 0 ? (
                        <span
                          className={styles.splitPrivate}
                          style={{ flexGrow: current.privateRevenue }}
                        >
                          {/* Bloco estreito demais não comporta o número: fica na legenda dos cartões. */}
                          {current.privateRevenue / revenue >= 0.12
                            ? formatShare(current.privateRevenue, revenue)
                            : null}
                        </span>
                      ) : null}
                      {current.planRevenue > 0 ? (
                        <span className={styles.splitPlan} style={{ flexGrow: current.planRevenue }}>
                          {current.planRevenue / revenue >= 0.12
                            ? formatShare(current.planRevenue, revenue)
                            : null}
                        </span>
                      ) : null}
                    </div>
                    <ul className={styles.splitLegend} aria-hidden="true">
                      <li>
                        <span className={styles.swatchPrivate} />
                        Particular
                      </li>
                      <li>
                        <span className={styles.swatchPlan} />
                        Convênio
                      </li>
                    </ul>
                  </div>
                ) : null}

                <div className={styles.chartRow}>
                  <ColumnChart
                    title="Faturamento por mês"
                    description={`${year}, em reais · ${who}`}
                    columns={columns}
                    series={[
                      {
                        name: "Particular",
                        tone: "primary",
                        values: data.months.map((month) => month.privateRevenue),
                      },
                      {
                        name: "Convênio",
                        tone: "secondary",
                        values: data.months.map((month) => month.planRevenue),
                      },
                    ]}
                    format={formatMoney}
                    formatAxis={formatCompact}
                  />
                </div>

                {origins.length ? (
                  <div className={styles.tableBlock}>
                    <h3 id="indicators-origin-title">Por origem</h3>
                    <div className={styles.tableScroll}>
                      <table className={styles.table} aria-labelledby="indicators-origin-title">
                        <thead>
                          <tr>
                            <th scope="col">Origem</th>
                            <th scope="col">Consultas</th>
                            <th scope="col">Faturamento</th>
                            <th scope="col">Parte do total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {origins.map((origin) => (
                            <tr key={origin.key}>
                              <th scope="row">{origin.name}</th>
                              <td>{formatInteger(origin.completed)}</td>
                              <td>{formatMoney(origin.revenue)}</td>
                              <td>{formatShare(origin.revenue, revenue)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <th scope="row">Total</th>
                            <td>{formatInteger(current.completed)}</td>
                            <td>{formatMoney(revenue)}</td>
                            <td>{revenue > 0 ? formatShare(revenue, revenue) : "—"}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                ) : null}

                {current.unpricedCompleted > 0 ? (
                  <p className={styles.unpriced}>
                    <StatusBadge tone="warning" icon={CircleAlert}>
                      {current.unpricedCompleted === 1
                        ? "1 consulta sem valor"
                        : `${formatInteger(current.unpricedCompleted)} consultas sem valor`}
                    </StatusBadge>
                    <span>
                      {current.unpricedCompleted === 1 ? "Ficou" : "Ficaram"} fora do faturamento.
                    </span>
                    {feeDoctors.length ? (
                      <button
                        type="button"
                        className={styles.linkButton}
                        onClick={() => setFeesOpen(true)}
                      >
                        Definir valores
                      </button>
                    ) : null}
                  </p>
                ) : null}

                <p className={styles.note}>
                  Faturamento é a soma do valor das consultas realizadas no período. Não indica o
                  que já foi recebido.
                </p>
              </>
            )}
          </section>

          {showDoctors ? (
            <section className={styles.panel} aria-labelledby="indicators-doctors-title">
              <h2 id="indicators-doctors-title">Por médico</h2>
              <div className={styles.tableScroll}>
                <table className={styles.table} aria-labelledby="indicators-doctors-title">
                  <thead>
                    <tr>
                      <th scope="col">Médico</th>
                      <th scope="col">Pacientes atendidos</th>
                      <th scope="col">Consultas realizadas</th>
                      <th scope="col">Faturamento</th>
                      <th scope="col">Parte do total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.doctors.map((doctor) => (
                      <tr key={doctor.doctorUserId}>
                        <th scope="row">
                          {doctorNames.get(doctor.doctorUserId) ?? "Médico fora da equipe atual"}
                        </th>
                        <td>{formatInteger(doctor.patientsAttended)}</td>
                        <td>{formatInteger(doctor.completed)}</td>
                        <td>{formatMoney(doctor.revenue)}</td>
                        <td>{revenue > 0 ? formatShare(doctor.revenue, revenue) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className={styles.note}>
                Um paciente atendido por dois médicos conta para cada um, e uma vez só no total da
                clínica.
              </p>
            </section>
          ) : null}
        </div>
      )}

      {feesOpen ? (
        <ConsultationFeesDialog
          doctors={feeDoctors}
          initialDoctorId={feeDoctors.some((doctor) => doctor.userId === doctorId) ? doctorId : undefined}
          onClose={() => setFeesOpen(false)}
        />
      ) : null}
    </div>
  );
}
