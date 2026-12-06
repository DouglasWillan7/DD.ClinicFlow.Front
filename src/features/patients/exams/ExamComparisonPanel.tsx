import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowDown, ArrowRight, ArrowUp, Search, X } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import type {
  ClinicalReferenceState,
  ExamComparisonPoint,
  ExamComparisonSeries,
} from "../../../api/types";
import { useAuth } from "../../../auth/AuthProvider";
import { ErrorBlock, LoadingBlock } from "../../../components/Feedback";
import { FilterChips } from "../../../components/FilterChips";
import { SegmentedControl } from "../../../components/SegmentedControl";
import { formatShortMonth } from "../assessmentMetrics";
import { formatDateOnly } from "../patientFormatters";
import { analyteLabel, referenceStateLabel } from "./clinicalReport";
import {
  buildChartSeries,
  collectionDates,
  comparisonColors,
  defaultChartSelection,
  examComparisonScopes,
  filterComparisonSeries,
  formatComparisonDelta,
  isChartable,
  isOutsideReference,
  normalizePatientExamComparison,
  pointsOn,
  seriesDetail,
  valueWithUnit,
  type ExamComparisonScope,
  type PatientExamComparisonTransport,
} from "./examComparison";
import { ExamComparisonChart } from "./ExamComparisonChart";
import { examKeys } from "./examQueries";
import { ExamReferenceCell } from "./ExamReference";
import { ExamsPanelHeader, type ExamsView } from "./ExamsPanelHeader";
import styles from "./ExamComparison.module.css";

type Format = "tabela" | "grafico";
type ChartMode = "agrupado" | "individual";

const formats: readonly { value: Format; label: string }[] = [
  { value: "tabela", label: "Tabela" },
  { value: "grafico", label: "Gráfico" },
];
const chartModes: readonly { value: ChartMode; label: string }[] = [
  { value: "agrupado", label: "Agrupado" },
  { value: "individual", label: "Individual" },
];

function stateIcon(state: ClinicalReferenceState) {
  if (state === "elevado") return <ArrowUp size={13} aria-hidden="true" />;
  if (state === "baixo") return <ArrowDown size={13} aria-hidden="true" />;
  if (state === "limítrofe") return <ArrowRight size={13} aria-hidden="true" />;
  return null;
}

function PointButton({
  series,
  point,
  onOpenExam,
}: {
  series: ExamComparisonSeries;
  point: ExamComparisonPoint;
  onOpenExam(examId: string): void;
}) {
  const flagged = isOutsideReference(point.referenceState) || point.referenceState === "limítrofe";
  const delta = formatComparisonDelta(point.deltaPercent);
  return (
    <button
      type="button"
      className={styles.pointButton}
      title={`Abrir o laudo de ${formatDateOnly(point.date)}`}
      aria-label={`${analyteLabel(series.name, series.subtitle)}, ${formatDateOnly(point.date)}: ${valueWithUnit(point.valueText, series.unit)}${flagged ? `, ${referenceStateLabel(point.referenceState)}` : ""}${delta ? `, ${delta} sobre a coleta anterior` : ""}. Abrir o laudo`}
      onClick={() => onOpenExam(point.examId)}
    >
      <span className={styles.pointValue} data-state={flagged ? point.referenceState : undefined}>
        {stateIcon(point.referenceState)}
        {point.valueText}
      </span>
      <span className={styles.delta}>{delta}</span>
    </button>
  );
}

function ComparisonTable({
  series,
  dates,
  numberOf,
  patientName,
  onOpenExam,
}: {
  series: ExamComparisonSeries[];
  /** Coletas das colunas, da mais recente para a mais antiga. */
  dates: string[];
  numberOf: ReadonlyMap<string, number>;
  patientName: string;
  onOpenExam(examId: string): void;
}) {
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table}>
        <caption className="srOnly">
          Resultados de exames de {patientName} por coleta, da mais recente para a mais antiga.
          Cada valor traz a variação em relação à coleta anterior do mesmo exame.
        </caption>
        <thead>
          <tr>
            <th scope="col">Exame</th>
            <th scope="col" className={styles.referenceCell}>Referência</th>
            {dates.map((date) => (
              <th key={date} scope="col" className={styles.numericHead}>
                <span className={styles.columnDate}>{formatDateOnly(date)}</span>
                <span className={styles.columnNumber}>Coleta {numberOf.get(date)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {series.map((item) => (
            <tr key={item.key}>
              <th scope="row">
                <span className={styles.rowName}>{item.name}</span>
                <span className={styles.rowDetail}>{seriesDetail(item) ?? "Sem unidade"}</span>
              </th>
              <td className={styles.referenceCell}>
                <ExamReferenceCell resultName={analyteLabel(item.name, item.subtitle)} reference={item} />
              </td>
              {dates.map((date) => {
                const points = pointsOn(item, date);
                return (
                  <td key={date} className={styles.numeric}>
                    {points.length === 0 ? (
                      <span className={styles.missing}>
                        <span aria-hidden="true">—</span>
                        <span className="srOnly">Sem resultado nesta coleta</span>
                      </span>
                    ) : (
                      points.map((point) => (
                        <PointButton
                          key={point.examId}
                          series={item}
                          point={point}
                          onOpenExam={onOpenExam}
                        />
                      ))
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ExamComparisonPanel({
  patientId,
  patientName,
  scopeExamId,
  scopeExamName,
  canAttachDocument,
  onClearScope,
  onOpenExam,
  onViewChange,
  onAttach,
}: {
  patientId: string;
  patientName: string;
  /** Laudo de onde o médico veio por "Comparar com outras coletas": só os exames dele. */
  scopeExamId?: string | null;
  scopeExamName?: string | null;
  canAttachDocument: boolean;
  onClearScope(): void;
  onOpenExam(examId: string): void;
  onViewChange(view: ExamsView): void;
  onAttach(): void;
}) {
  const { request } = useAuth();
  const [format, setFormat] = useState<Format>("tabela");
  const [chartMode, setChartMode] = useState<ChartMode>("agrupado");
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<ExamComparisonScope>("all");
  // Séries que o médico ligou ou desligou no gráfico; sem escolha, vale a seleção inicial.
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);

  const comparison = useQuery({
    queryKey: examKeys.comparison(patientId),
    queryFn: async () => normalizePatientExamComparison(
      await request<PatientExamComparisonTransport>(`/exams/patients/${patientId}/comparison`),
    ),
  });

  const all = useMemo(() => comparison.data?.series ?? [], [comparison.data]);
  const allDates = useMemo(() => collectionDates(all), [all]);
  const numberOf = useMemo(
    () => new Map(allDates.map((date, index) => [date, index + 1])),
    [allDates],
  );
  const colors = useMemo(() => comparisonColors(all), [all]);
  // Laudo do escopo sem série nenhuma (não validado, ou só resultados que não se comparam): o
  // recorte é ignorado em vez de mostrar uma tabela vazia.
  const scoped = Boolean(scopeExamId) &&
    all.some((item) => item.points.some((point) => point.examId === scopeExamId));
  const visible = useMemo(
    () => filterComparisonSeries(all, { search, scope, examId: scoped ? scopeExamId : null }),
    [all, search, scope, scoped, scopeExamId],
  );
  const dates = useMemo(() => collectionDates(visible), [visible]);
  const chartable = useMemo(() => visible.filter(isChartable), [visible]);
  const selected = useMemo(() => {
    const keys = chosen ?? new Set(defaultChartSelection(visible));
    return chartable.filter((item) => keys.has(item.key));
  }, [chartable, chosen, visible]);
  const chartSeries = useMemo(
    () => buildChartSeries(selected, dates, colors),
    [selected, dates, colors],
  );

  function toggleSeries(key: string) {
    const next = new Set(chosen ?? defaultChartSelection(visible));
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setChosen(next);
  }

  const period = allDates.length === 0
    ? null
    : formatShortMonth(allDates[0]) === formatShortMonth(allDates[allDates.length - 1])
      ? formatShortMonth(allDates[0])
      : `${formatShortMonth(allDates[0])} – ${formatShortMonth(allDates[allDates.length - 1])}`;
  const meta = comparison.isLoading || comparison.isError
    ? "Resultados validados lado a lado, por coleta."
    : allDates.length === 0
      ? "Nenhum laudo validado com resultados"
      : `${allDates.length} ${allDates.length === 1 ? "coleta" : "coletas"} com laudo validado · ${period}`;
  const filtered = Boolean(search.trim()) || scope !== "all";

  return (
    <section className={styles.panel} aria-labelledby="exam-comparison-title">
      <ExamsPanelHeader
        titleId="exam-comparison-title"
        meta={meta}
        view="comparativo"
        onViewChange={onViewChange}
        canAttachDocument={canAttachDocument}
        onAttach={onAttach}
      />

      {comparison.isLoading ? (
        <LoadingBlock label="Carregando o comparativo…" />
      ) : comparison.isError ? (
        <ErrorBlock
          message="Não foi possível carregar o comparativo de exames."
          retry={() => void comparison.refetch()}
        />
      ) : all.length === 0 ? (
        <p className={styles.empty}>
          O comparativo aparece quando houver um laudo validado com resultados. A partir da segunda
          coleta, cada valor passa a mostrar a variação.
        </p>
      ) : (
        <>
          <div className={styles.toolbar} role="group" aria-label="Filtros do comparativo">
            <div className={styles.searchWrap}>
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                aria-label="Buscar exame no comparativo"
                placeholder="Buscar exame"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <FilterChips
              label="Filtrar resultados"
              options={examComparisonScopes}
              value={scope}
              onChange={(value) => setScope(value)}
            />
            {scoped ? (
              <span className={styles.scopeChip}>
                {scopeExamName ? `Só os exames do laudo “${scopeExamName}”` : "Só os exames do laudo aberto"}
                <button type="button" aria-label="Mostrar todos os exames" title="Mostrar todos os exames" onClick={onClearScope}>
                  <X size={16} aria-hidden="true" />
                </button>
              </span>
            ) : null}
            <span className={styles.spacer} />
            <SegmentedControl
              label="Formato de visualização"
              options={formats}
              value={format}
              onChange={(value) => setFormat(value)}
            />
          </div>

          {visible.length === 0 ? (
            <div className={styles.empty}>
              <p>Nenhum exame corresponde aos filtros.</p>
              {filtered ? (
                <button
                  type="button"
                  className={styles.linkButton}
                  onClick={() => {
                    setSearch("");
                    setScope("all");
                  }}
                >
                  Limpar filtros
                </button>
              ) : null}
            </div>
          ) : format === "tabela" ? (
            <>
              <ComparisonTable
                series={visible}
                dates={[...dates].reverse()}
                numberOf={numberOf}
                patientName={patientName}
                onOpenExam={onOpenExam}
              />
              <p className={styles.tableNote}>
                A variação compara com a coleta anterior do mesmo exame. Seta e cor marcam o valor
                fora da referência do próprio laudo; a coluna Referência mostra a do laudo mais
                recente. Só entram laudos validados. Clique num valor para abrir o laudo de onde
                ele veio.
              </p>
            </>
          ) : chartable.length === 0 ? (
            <p className={styles.empty}>
              O gráfico precisa de pelo menos duas coletas com valor numérico do mesmo exame.
            </p>
          ) : (
            <>
              <div className={styles.chartControls}>
                <SegmentedControl
                  label="Modo do gráfico"
                  options={chartModes}
                  value={chartMode}
                  onChange={(value) => setChartMode(value)}
                />
                <span className={styles.controlsDivider} aria-hidden="true" />
                <div className={styles.chips} role="group" aria-label="Exames exibidos">
                  {chartable.map((item) => {
                    const on = selected.includes(item);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        className={clsx(styles.chip, on && styles.chipOn)}
                        style={{ "--series-color": colors.get(item.key) } as CSSProperties}
                        aria-pressed={on}
                        onClick={() => toggleSeries(item.key)}
                      >
                        <span className={styles.chipDot} aria-hidden="true" />
                        {analyteLabel(item.name, item.subtitle)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {chartSeries.length === 0 ? (
                <p className={styles.empty}>
                  Selecione ao menos um exame acima para visualizar o gráfico.
                </p>
              ) : (
                <ExamComparisonChart mode={chartMode} series={chartSeries} dates={dates} />
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
