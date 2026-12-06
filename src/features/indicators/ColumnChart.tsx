import clsx from "clsx";
import { niceScale } from "./indicators";
import styles from "./ColumnChart.module.css";

/** Altura da área do gráfico; a mesma medida está em `.plot` no CSS. */
const plotHeight = 180;

export interface ChartSeries {
  name: string;
  /** A série mais clara é sempre a segunda: a cor acompanha a série, não a posição. */
  tone: "primary" | "secondary";
  values: number[];
}

export interface ChartColumn {
  /** Rótulo curto do eixo ("jan"). */
  label: string;
  /** Nome completo para tooltip, tabela e leitor de tela ("janeiro de 2026"). */
  name: string;
  /** Faz parte do período escolhido; as demais colunas ficam esmaecidas. */
  highlighted: boolean;
}

/**
 * Colunas por mês, simples ou empilhadas. Cada coluna tem nome acessível e tooltip
 * (mouse e foco), e todo gráfico tem a versão em tabela: a série clara não tem
 * contraste suficiente com o fundo para depender só da cor.
 */
export function ColumnChart({
  title,
  description,
  columns,
  series,
  format,
  formatAxis,
  integer = false,
}: {
  title: string;
  description: string;
  columns: ChartColumn[];
  series: ChartSeries[];
  /** Valor por extenso (tooltip, tabela e nome acessível). */
  format(value: number): string;
  /** Valor curto para o eixo e para o topo da coluna. */
  formatAxis(value: number): string;
  /** Contagens: o eixo só usa números inteiros. */
  integer?: boolean;
}) {
  const stacked = series.length > 1;
  const totals = columns.map((_, index) =>
    series.reduce((sum, item) => sum + (item.values[index] ?? 0), 0),
  );
  const scale = niceScale(Math.max(0, ...totals), { integer });
  // Número no topo só quando o período tem até 3 meses: em toda coluna vira ruído.
  const labelTops = columns.filter((column) => column.highlighted).length <= 3;

  function lines(index: number) {
    const parts = series.map((item) => `${item.name}: ${format(item.values[index] ?? 0)}`);
    if (stacked) parts.push(`Total: ${format(totals[index])}`);
    return parts;
  }

  return (
    <div className={styles.block}>
      <h3>{title}</h3>
      <p className={styles.description}>{description}</p>

      {stacked ? (
        <ul className={styles.legend} aria-label="Legenda">
          {series.map((item) => (
            <li key={item.name}>
              <span className={clsx(styles.swatch, styles[item.tone])} aria-hidden="true" />
              {item.name}
            </li>
          ))}
        </ul>
      ) : null}

      <div className={styles.chart} role="group" aria-label={title}>
        <div className={styles.axis} aria-hidden="true">
          {/* Reserva a largura do maior rótulo: as marcas são posicionadas por cima. */}
          <span className={styles.sizer}>{formatAxis(scale.top)}</span>
          {scale.ticks.map((tick) => (
            <span key={tick} style={{ bottom: `${(tick / scale.top) * 100}%` }}>
              {formatAxis(tick)}
            </span>
          ))}
        </div>

        <div className={styles.plot}>
          {scale.ticks.slice(1).map((tick) => (
            <span
              key={tick}
              className={styles.gridline}
              style={{ bottom: `${(tick / scale.top) * 100}%` }}
              aria-hidden="true"
            />
          ))}
          <div className={styles.columns}>
            {columns.map((column, index) => (
              <div
                key={column.name}
                className={clsx(styles.column, !column.highlighted && styles.dimmed)}
                role="img"
                tabIndex={0}
                aria-label={`${column.name}: ${lines(index).join(", ")}`}
                data-edge={index < 2 ? "start" : index >= columns.length - 2 ? "end" : undefined}
              >
                {/* Mesma anatomia do tooltip das Avaliações: nome do ponto, uma linha por
                    série com a marca da cor e o valor à direita. */}
                <span className={styles.tooltip} aria-hidden="true">
                  <strong>{column.name}</strong>
                  {series.map((item) => (
                    <span key={item.name} className={styles.tooltipRow}>
                      <span className={clsx(styles.tooltipDot, styles[item.tone])} />
                      {item.name}
                      <b>{format(item.values[index] ?? 0)}</b>
                    </span>
                  ))}
                  {stacked ? (
                    <span className={clsx(styles.tooltipRow, styles.tooltipTotal)}>
                      Total
                      <b>{format(totals[index])}</b>
                    </span>
                  ) : null}
                </span>
                {column.highlighted && labelTops ? (
                  <span className={styles.top} aria-hidden="true">
                    {formatAxis(totals[index])}
                  </span>
                ) : null}
                <span className={styles.stack} aria-hidden="true">
                  {series.map((item) => {
                    const height = Math.round(((item.values[index] ?? 0) / scale.top) * plotHeight);
                    return height > 0 ? (
                      <span
                        key={item.name}
                        className={clsx(styles.segment, styles[item.tone])}
                        style={{ height }}
                      />
                    ) : null;
                  })}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className={styles.months} aria-hidden="true">
          {columns.map((column) => (
            <span key={column.name} className={clsx(column.highlighted && styles.currentMonth)}>
              {column.label}
            </span>
          ))}
        </div>
      </div>

      <details className={styles.tableView}>
        <summary>Ver como tabela</summary>
        <div className={styles.tableScroll}>
          <table aria-label={title}>
            <thead>
              <tr>
                <th scope="col">Mês</th>
                {series.map((item) => (
                  <th key={item.name} scope="col">
                    {item.name}
                  </th>
                ))}
                {stacked ? <th scope="col">Total</th> : null}
              </tr>
            </thead>
            <tbody>
              {columns.map((column, index) => (
                <tr key={column.name}>
                  <th scope="row">{column.name}</th>
                  {series.map((item) => (
                    <td key={item.name}>{format(item.values[index] ?? 0)}</td>
                  ))}
                  {stacked ? <td>{format(totals[index])}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
