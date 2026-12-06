import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { formatShortMonth } from "../assessmentMetrics";
import { formatDateOnly } from "../patientFormatters";
import { analyteLabel, referenceStateLabel } from "./clinicalReport";
import {
  formatComparisonDelta,
  isOutsideReference,
  pointsOn,
  valueWithUnit,
  type ComparisonChartSeries,
} from "./examComparison";
import styles from "./ExamComparison.module.css";

const PLOT = { width: 1040, height: 400, padX: 20, top: 18, bottom: 352 };
const GRIDLINES = [0, 1, 2, 3, 4];

function xAt(index: number, count: number) {
  if (count <= 1) return PLOT.width / 2;
  return PLOT.padX + (index * (PLOT.width - 2 * PLOT.padX)) / (count - 1);
}

/** Escala normalizada por série: o gráfico agrupado compara tendências, não grandezas. */
function yAt(value: number, min: number, max: number) {
  const span = max - min || 1;
  return PLOT.bottom - ((value - min) / span) * (PLOT.bottom - PLOT.top);
}

function seriesStyle(color: string) {
  return { "--series-color": color } as CSSProperties;
}

function seriesLabel(item: ComparisonChartSeries) {
  return analyteLabel(item.series.name, item.series.subtitle);
}

/** O que a série mediu numa coleta, para a dica e para o leitor de tela. */
function valueOn(item: ComparisonChartSeries, date: string) {
  const points = pointsOn(item.series, date);
  if (points.length === 0) return "sem medição";
  return points.map((point) => valueWithUnit(point.valueText, item.series.unit)).join(" e ");
}

/** Painel único com as séries escolhidas sobrepostas em escala normalizada. */
function GroupedChart({ series, dates }: { series: ComparisonChartSeries[]; dates: string[] }) {
  const count = dates.length;
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [focusIndex, setFocusIndex] = useState(count - 1);
  const hitRefs = useRef<Array<SVGRectElement | null>>([]);
  // Um filtro encurta o eixo; o tab stop é recortado para não apontar para uma coluna que sumiu.
  const tabStop = Math.max(0, Math.min(focusIndex, count - 1));

  function moveFocus(next: number) {
    const clamped = Math.max(0, Math.min(count - 1, next));
    setFocusIndex(clamped);
    setActiveIndex(clamped);
    hitRefs.current[clamped]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<SVGRectElement>, index: number) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      moveFocus(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveFocus(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveFocus(0);
    } else if (event.key === "End") {
      event.preventDefault();
      moveFocus(count - 1);
    } else if (event.key === "Escape") {
      setActiveIndex(null);
    }
  }

  const activeDate = activeIndex === null ? null : dates[activeIndex];
  const columnWidth = count <= 1 ? PLOT.width : (PLOT.width - 2 * PLOT.padX) / (count - 1);
  // A dica não sai do painel nas coletas das pontas.
  const tooltipLeft = Math.min(86, Math.max(14, (xAt(activeIndex ?? 0, count) / PLOT.width) * 100));

  return (
    <figure className={styles.chartPanel}>
      <div className={styles.chartArea}>
        <svg
          className={styles.chartSvg}
          viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
          role="img"
          aria-label={`Evolução de ${series.map(seriesLabel).join(", ")} em ${count} coletas`}
        >
          {GRIDLINES.map((line) => {
            const y = PLOT.top + ((PLOT.bottom - PLOT.top) * line) / 4;
            return (
              <line
                key={line}
                className={styles.gridline}
                x1={PLOT.padX}
                y1={y}
                x2={PLOT.width - PLOT.padX}
                y2={y}
              />
            );
          })}

          {dates.map((date, index) => (
            <text
              key={date}
              className={styles.axisLabel}
              x={xAt(index, count)}
              y={PLOT.height - 16}
              textAnchor={count > 1 && index === 0 ? "start" : count > 1 && index === count - 1 ? "end" : "middle"}
            >
              {formatShortMonth(date)}
            </text>
          ))}

          {activeIndex !== null ? (
            <line
              className={styles.marker}
              x1={xAt(activeIndex, count)}
              y1={PLOT.top}
              x2={xAt(activeIndex, count)}
              y2={PLOT.bottom}
            />
          ) : null}

          {series.map((item) => (
            <g key={item.series.key} style={seriesStyle(item.color)}>
              <path
                className={styles.line}
                d={item.samples
                  .map((sample, position) =>
                    `${position === 0 ? "M" : "L"}${xAt(sample.index, count).toFixed(1)},${yAt(sample.value, item.min, item.max).toFixed(1)}`)
                  .join(" ")}
              />
              {item.samples.map((sample) => (
                <circle
                  key={`${sample.point.examId}:${sample.index}`}
                  className={styles.point}
                  cx={xAt(sample.index, count)}
                  cy={yAt(sample.value, item.min, item.max)}
                  r={3.2}
                />
              ))}
            </g>
          ))}

          {dates.map((date, index) => (
            <rect
              key={date}
              ref={(node) => {
                hitRefs.current[index] = node;
              }}
              className={styles.hitArea}
              x={xAt(index, count) - columnWidth / 2}
              y={PLOT.top}
              width={columnWidth}
              height={PLOT.bottom - PLOT.top}
              tabIndex={index === tabStop ? 0 : -1}
              role="button"
              aria-label={`${formatDateOnly(date)}: ${series
                .map((item) => `${seriesLabel(item)} ${valueOn(item, date)}`)
                .join(", ")}`}
              onMouseEnter={() => setActiveIndex(index)}
              onMouseLeave={() => setActiveIndex(null)}
              onFocus={() => {
                setFocusIndex(index);
                setActiveIndex(index);
              }}
              onBlur={() => setActiveIndex(null)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            />
          ))}
        </svg>

        {activeDate ? (
          <div className={styles.tooltip} style={{ left: `${tooltipLeft}%` }} aria-hidden="true">
            <strong>{formatDateOnly(activeDate)}</strong>
            <ul>
              {series.map((item) => (
                <li key={item.series.key} style={seriesStyle(item.color)}>
                  <span className={styles.tooltipDot} />
                  {seriesLabel(item)}
                  <b>{pointsOn(item.series, activeDate).length > 0 ? valueOn(item, activeDate) : "—"}</b>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <figcaption className={styles.chartNote}>
        Escala normalizada por exame (mínimo–máximo do período) para comparar tendências. Use a
        vista Tabela para os valores absolutos.
      </figcaption>
    </figure>
  );
}

function Sparkline({ item, count }: { item: ComparisonChartSeries; count: number }) {
  const width = 320;
  const height = 110;
  const padX = 4;
  const top = 8;
  const bottom = height - 8;

  const x = (index: number) =>
    count <= 1 ? width / 2 : padX + (index * (width - 2 * padX)) / (count - 1);
  const y = (value: number) => {
    const span = item.max - item.min || 1;
    return bottom - ((value - item.min) / span) * (bottom - top);
  };

  const path = item.samples
    .map((sample, position) =>
      `${position === 0 ? "M" : "L"}${x(sample.index).toFixed(1)},${y(sample.value).toFixed(1)}`)
    .join(" ");
  const first = item.samples[0];
  const last = item.latest;

  return (
    <svg className={styles.sparkline} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
      <path
        className={styles.sparkArea}
        d={`${path} L${x(last.index).toFixed(1)},${bottom + 8} L${x(first.index).toFixed(1)},${bottom + 8} Z`}
      />
      <path className={styles.sparkLine} d={path} />
      <circle className={styles.sparkPoint} cx={x(last.index)} cy={y(last.value)} r={4} />
    </svg>
  );
}

/** Um cartão por exame, cada um na sua escala real. */
function IndividualCharts({ series, dates }: { series: ComparisonChartSeries[]; dates: string[] }) {
  return (
    <ul className={styles.cardGrid}>
      {series.map((item) => {
        const latest = item.latest.point;
        const outside = isOutsideReference(latest.referenceState);
        const delta = formatComparisonDelta(latest.deltaPercent);
        return (
          <li key={item.series.key} className={styles.seriesCard} style={seriesStyle(item.color)}>
            <div className={styles.seriesCardHead}>
              <span className={styles.seriesCardName}>{seriesLabel(item)}</span>
              <span className={styles.seriesCardValue} data-outside={outside ? "true" : undefined}>
                {latest.valueText}
                {item.series.unit ? <small>{item.series.unit}</small> : null}
              </span>
            </div>

            <span className={styles.seriesCardLine}>
              {outside ? <b data-outside="true">{referenceStateLabel(latest.referenceState)}</b> : null}
              {outside && delta ? " · " : null}
              {delta ? <><b>{delta}</b> vs coleta anterior</> : null}
              {!outside && !delta ? "Sem variação calculada" : null}
            </span>
            {item.series.referenceText ? (
              <span className={styles.seriesCardLine}>Referência {item.series.referenceText}</span>
            ) : null}

            <Sparkline item={item} count={dates.length} />
            <div className={styles.seriesCardRange}>
              <span>{formatShortMonth(item.samples[0].point.date)}</span>
              <span>{formatShortMonth(latest.date)}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ExamComparisonChart({
  mode,
  series,
  dates,
}: {
  mode: "agrupado" | "individual";
  series: ComparisonChartSeries[];
  /** Coletas no eixo X, da mais antiga para a mais recente. */
  dates: string[];
}) {
  if (mode === "individual") return <IndividualCharts series={series} dates={dates} />;
  return <GroupedChart series={series} dates={dates} />;
}
