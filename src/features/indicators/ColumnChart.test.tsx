import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { ColumnChart, type ChartColumn } from "./ColumnChart";

const names = ["janeiro", "fevereiro", "março", "abril", "maio", "junho"];

function columns(highlighted: number[]): ChartColumn[] {
  return names.map((name, index) => ({
    label: name.slice(0, 3),
    name: `${name} de 2026`,
    highlighted: highlighted.includes(index),
  }));
}

const format = (value: number) => `${value} un`;
const formatAxis = (value: number) => String(value);

test("série única: sem legenda, número no topo só nos meses do período", () => {
  render(
    <ColumnChart
      title="Pacientes atendidos por mês"
      description="2026"
      columns={columns([4, 5])}
      series={[{ name: "Pacientes atendidos", tone: "primary", values: [10, 20, 30, 40, 50, 97] }]}
      format={format}
      formatAxis={formatAxis}
      integer
    />,
  );

  expect(screen.getByRole("heading", { name: "Pacientes atendidos por mês" })).toBeVisible();
  expect(screen.queryByRole("list", { name: "Legenda" })).not.toBeInTheDocument();
  const june = screen.getByRole("img", { name: "junho de 2026: Pacientes atendidos: 97 un" });
  // O 97 aparece no topo da coluna; o 100 é só a marca do eixo.
  expect(within(june).getByText("97")).toBeInTheDocument();
  const january = screen.getByRole("img", { name: "janeiro de 2026: Pacientes atendidos: 10 un" });
  expect(within(january).queryByText("10")).not.toBeInTheDocument();
  expect(june).toHaveAttribute("tabindex", "0");
});

test("com mais de três meses no período, nenhum topo recebe número", () => {
  render(
    <ColumnChart
      title="Pacientes atendidos por mês"
      description="2026"
      columns={columns([0, 1, 2, 3])}
      series={[{ name: "Pacientes atendidos", tone: "primary", values: [10, 20, 30, 40, 50, 97] }]}
      format={format}
      formatAxis={formatAxis}
      integer
    />,
  );

  const april = screen.getByRole("img", { name: "abril de 2026: Pacientes atendidos: 40 un" });
  expect(within(april).queryByText("40")).not.toBeInTheDocument();
});

test("duas séries: legenda, total no tooltip e na tabela", () => {
  render(
    <ColumnChart
      title="Faturamento por mês"
      description="2026, em reais"
      columns={columns([5])}
      series={[
        { name: "Particular", tone: "primary", values: [0, 0, 0, 0, 0, 300] },
        { name: "Convênio", tone: "secondary", values: [0, 0, 0, 0, 0, 100] },
      ]}
      format={format}
      formatAxis={formatAxis}
    />,
  );

  expect(screen.getByRole("list", { name: "Legenda" })).toHaveTextContent("ParticularConvênio");
  const june = screen.getByRole("img", {
    name: "junho de 2026: Particular: 300 un, Convênio: 100 un, Total: 400 un",
  });
  // O tooltip traz uma linha por série e o total, com o valor separado do nome.
  expect(june).toHaveTextContent("junho de 2026Particular300 unConvênio100 unTotal400 un");
  const table = screen.getByRole("table", { name: "Faturamento por mês", hidden: true });
  const lastRow = within(table).getAllByRole("row", { hidden: true }).at(-1)!;
  expect(lastRow).toHaveTextContent("junho de 2026300 un100 un400 un");
  expect(screen.getByText("Ver como tabela")).toBeInTheDocument();
});
