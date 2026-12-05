import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type {
  AuthResponse,
  ClinicRole,
  HealthcarePlan,
  IndicatorsResponse,
  IndicatorTotals,
  Member,
} from "../../api/types";
import { IndicatorsPage } from "./IndicatorsPage";

const clinicId = "11111111-1111-1111-1111-111111111111";
const lastMonth = "from=2026-11-01&to=2026-11-30&compareFrom=2026-10-01&compareTo=2026-10-31";

const catalog: HealthcarePlan[] = [
  { id: "plan-amil", name: "Amil" },
  { id: "plan-unimed", name: "Unimed" },
];

const members: Member[] = [
  {
    userClinicId: "membership-1",
    userId: "user-1",
    displayName: "Dra. Marina Lopes",
    role: "Doctor",
    isAdmin: true,
    specialty: "Cardiologia",
    defaultAppointmentDurationMinutes: 30,
  },
  {
    userClinicId: "membership-2",
    userId: "user-2",
    displayName: "Dr. André Costa",
    role: "Doctor",
    isAdmin: false,
    specialty: null,
    defaultAppointmentDurationMinutes: 30,
  },
  {
    userClinicId: "membership-3",
    userId: "user-3",
    displayName: "Enf. Beatriz Lima",
    role: "Nurse",
    isAdmin: false,
    specialty: null,
    defaultAppointmentDurationMinutes: null,
  },
];

function totals(overrides: Partial<IndicatorTotals> = {}): IndicatorTotals {
  return {
    patientsAttended: 92,
    newPatients: 21,
    completed: 112,
    noShows: 7,
    cancelled: 9,
    inPerson: 84,
    teleconsultation: 28,
    privateCompleted: 50,
    planCompleted: 62,
    privateRevenue: 19000,
    planRevenue: 8655,
    unpricedCompleted: 4,
    averageDurationMinutes: 27,
    averageWaitMinutes: 9,
    ...overrides,
  };
}

function indicators(overrides: Partial<IndicatorsResponse> = {}): IndicatorsResponse {
  return {
    from: "2026-11-01",
    to: "2026-11-30",
    doctorUserId: "user-1",
    current: totals(),
    previous: totals({ patientsAttended: 97, completed: 118, noShows: 7, privateRevenue: 20140, planRevenue: 9090 }),
    months: Array.from({ length: 12 }, (_, index) => {
      const november = index === 10;
      return {
        month: `2026-${String(index + 1).padStart(2, "0")}`,
        patientsAttended: november ? 92 : 0,
        completed: november ? 112 : 0,
        privateRevenue: november ? 19000 : 0,
        planRevenue: november ? 8655 : 0,
      };
    }),
    origins: [
      { healthcarePlanId: "plan-unimed", completed: 62, revenue: 8655 },
      { healthcarePlanId: null, completed: 50, revenue: 19000 },
    ],
    doctors: [],
    ...overrides,
  };
}

function sessionOf(clinicRole: ClinicRole, isAdmin: boolean): AuthResponse {
  return {
    userId: "user-1",
    name: "Dra. Marina Lopes",
    email: "marina@example.test",
    phone: "+5511999999999",
    clinicId,
    clinicName: "Clínica Horizonte",
    userClinicId: "membership-1",
    clinicRole,
    isAdmin,
    roles: isAdmin ? [clinicRole, "Admin"] : [clinicRole],
    availableClinics: [],
    tokens: {
      accessToken: "access",
      refreshToken: "refresh",
      accessTokenExpiresAtUtc: "2099-01-01T00:00:00Z",
    },
  };
}

let session: AuthResponse;
let initialSearch: string;
let indicatorsResponse: (path: string) => IndicatorsResponse;
const requestMock = vi.fn();

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ session, request: requestMock }),
}));

// A tela guarda período e médico na URL; o mock mantém essa busca em estado.
vi.mock("../../app/navigation", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
  useSearchParams: () => {
    const [params, setParams] = useState(() => new URLSearchParams(initialSearch));
    return [
      params,
      (next: URLSearchParams | ((current: URLSearchParams) => URLSearchParams)) =>
        setParams((current) => (typeof next === "function" ? next(current) : next)),
    ];
  },
}));

function indicatorCalls() {
  return requestMock.mock.calls
    .map(([path]) => String(path))
    .filter((path) => path.startsWith("/indicators"));
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <IndicatorsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  // Só o relógio é fixado: os períodos partem de "hoje" no fuso da clínica.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T13:12:00Z"));
  session = sessionOf("Doctor", false);
  initialSearch = "";
  indicatorsResponse = (path) =>
    path.includes("doctorId=")
      ? indicators()
      : indicators({
          doctorUserId: null,
          doctors: [
            { doctorUserId: "user-1", patientsAttended: 92, completed: 112, revenue: 27655 },
            { doctorUserId: "user-2", patientsAttended: 40, completed: 51, revenue: 0 },
          ],
        });
  requestMock.mockReset();
  requestMock.mockImplementation(async (path: string) => {
    if (path === "/clinics/current") return { id: clinicId, timeZoneId: "America/Sao_Paulo" };
    if (path === `/clinics/${clinicId}/members/summary`) return members;
    if (path === "/healthcare-plans") return catalog;
    if (path.startsWith("/indicators")) return indicatorsResponse(path);
    if (path === "/doctors/user-1/consultation-fees") {
      return { doctorUserId: "user-1", privateAmount: null, plans: [], unpricedCompleted: 4 };
    }
    if (path === `/clinics/${clinicId}/members/membership-1/healthcare-plans`) {
      return { userClinicId: "membership-1", mode: "ClinicDefault", healthcarePlanIds: [] };
    }
    throw new Error(`Rota sem mock: ${path}`);
  });
});

afterEach(() => {
  vi.useRealTimers();
});

test("médico sem administração vê só os próprios números do mês passado, sem seletor", async () => {
  renderPage();

  const care = await screen.findByRole("region", { name: "Atendimento" });
  expect(indicatorCalls()).toEqual([`/indicators?${lastMonth}&doctorId=user-1`]);
  expect(requestMock).not.toHaveBeenCalledWith(`/clinics/${clinicId}/members/summary`);
  expect(screen.queryByRole("combobox", { name: "Médico" })).not.toBeInTheDocument();
  expect(screen.getByText("1 a 30 de novembro de 2026 · Seus atendimentos")).toBeVisible();
  expect(screen.getByRole("button", { name: "Mês passado" })).toHaveAttribute("aria-pressed", "true");

  // O rótulo e o número ficam no mesmo cartão; a variação vem com sinal e período.
  const attended = within(care).getByText("Pacientes atendidos", { selector: "dt" }).parentElement!;
  expect(within(attended).getByText("92")).toBeVisible();
  expect(within(attended).getByText(/−5 vs\. outubro/)).toBeVisible();
  const noShows = within(care).getByText("Faltas", { selector: "dt" }).parentElement!;
  expect(within(noShows).getByText(/Sem variação vs\. outubro/)).toBeVisible();
  expect(within(noShows).getByText("5% das consultas marcadas")).toBeVisible();

  expect(within(care).getByText("Duração média")).toBeVisible();
  expect(within(care).getByText("27 min")).toBeVisible();
  expect(screen.queryByRole("region", { name: "Por médico" })).not.toBeInTheDocument();
});

test("faturamento separa particular e convênio e nomeia as origens pelo catálogo", async () => {
  renderPage();

  const revenue = await screen.findByRole("region", { name: "Faturamento" });
  const total = within(revenue).getByText("Faturamento no período").parentElement!;
  expect(within(total).getByText(/R\$\s27\.655/)).toBeVisible();
  expect(within(total).getByText(/−R\$\s1\.575 vs\. outubro/)).toBeVisible();
  expect(within(revenue).getByText(/69% do faturamento · 50 consultas/)).toBeVisible();
  expect(within(revenue).getByText(/31% do faturamento · 62 consultas/)).toBeVisible();
  // 27.655 / 108 consultas com valor.
  const ticket = within(revenue).getByText("Valor médio por consulta").parentElement!;
  expect(within(ticket).getByText(/R\$\s256/)).toBeVisible();
  expect(
    within(revenue).getByRole("img", { name: "Particular 69%, convênio 31% do faturamento" }),
  ).toBeVisible();

  const origins = within(revenue).getByRole("table", { name: "Por origem" });
  const rows = within(origins).getAllByRole("row").map((row) => row.textContent?.replace(/\u00a0/g, " "));
  expect(rows).toEqual([
    "OrigemConsultasFaturamentoParte do total",
    "Particular50R$ 19.00069%",
    "Unimed62R$ 8.65531%",
    "Total112R$ 27.655100%",
  ]);
  expect(
    within(revenue).getByText(
      "Faturamento é a soma do valor das consultas realizadas no período. Não indica o que já foi recebido.",
    ),
  ).toBeVisible();
});

test("cada coluna do gráfico tem nome acessível e o gráfico tem a versão em tabela", async () => {
  renderPage();

  expect(
    await screen.findByRole("img", { name: "novembro de 2026: Pacientes atendidos: 92" }),
  ).toBeVisible();
  expect(
    screen.getByRole("img", {
      name: /^novembro de 2026: Particular: R\$\s19\.000, Convênio: R\$\s8\.655, Total: R\$\s27\.655$/,
    }),
  ).toBeVisible();
  // Meses fora do período continuam no gráfico, só esmaecidos.
  expect(screen.getByRole("img", { name: "outubro de 2026: Pacientes atendidos: 0" })).toBeInTheDocument();
  expect(
    screen.getByRole("table", { name: "Pacientes atendidos por mês", hidden: true }),
  ).toBeInTheDocument();
  const revenueTable = screen.getByRole("table", { name: "Faturamento por mês", hidden: true });
  expect(within(revenueTable).getAllByRole("row", { hidden: true })).toHaveLength(13);
  expect(screen.getByRole("list", { name: "Legenda" })).toHaveTextContent("ParticularConvênio");
});

test("avisa das consultas sem valor e leva à tabela de valores", async () => {
  const user = userEvent.setup();
  renderPage();

  const revenue = await screen.findByRole("region", { name: "Faturamento" });
  expect(within(revenue).getByText("4 consultas sem valor")).toBeVisible();
  expect(within(revenue).getByText("Ficaram fora do faturamento.")).toBeVisible();

  await user.click(within(revenue).getByRole("button", { name: "Definir valores" }));
  const dialog = await screen.findByRole("dialog", { name: "Valores da consulta" });
  expect(await within(dialog).findByLabelText("Consulta particular (R$)")).toBeVisible();
  // O médico define a própria tabela: não há o que escolher.
  expect(within(dialog).queryByLabelText("Médico")).not.toBeInTheDocument();
});

test("sem nenhum valor registrado, o faturamento ensina a definir a tabela", async () => {
  indicatorsResponse = () =>
    indicators({
      current: totals({ privateRevenue: 0, planRevenue: 0, unpricedCompleted: 112 }),
      previous: null,
      months: indicators().months.map((month) => ({ ...month, privateRevenue: 0, planRevenue: 0 })),
      origins: [{ healthcarePlanId: null, completed: 112, revenue: 0 }],
    });
  renderPage();

  const revenue = await screen.findByRole("region", { name: "Faturamento" });
  expect(
    within(revenue).getByText("Defina o valor das consultas para ver o faturamento"),
  ).toBeVisible();
  expect(within(revenue).getByRole("button", { name: "Definir valores" })).toBeVisible();
  expect(within(revenue).queryByText("Faturamento no período")).not.toBeInTheDocument();
  expect(within(revenue).queryByRole("table")).not.toBeInTheDocument();
  // Sem período de comparação a API não manda `previous`: nenhuma variação é inventada.
  expect(screen.queryByText(/vs\. outubro/)).not.toBeInTheDocument();
});

test("tempos só aparecem quando a API tem a medida", async () => {
  indicatorsResponse = () =>
    indicators({ current: totals({ averageDurationMinutes: null, averageWaitMinutes: 12 }) });
  const { unmount } = renderPage();

  const care = await screen.findByRole("region", { name: "Atendimento" });
  expect(within(care).getByText("Espera após a chegada")).toBeVisible();
  expect(within(care).getByText("12 min", { exact: false })).toBeVisible();
  expect(within(care).queryByText("Duração média")).not.toBeInTheDocument();
  unmount();

  indicatorsResponse = () =>
    indicators({ current: totals({ averageDurationMinutes: null, averageWaitMinutes: null }) });
  renderPage();
  const withoutTimes = await screen.findByRole("region", { name: "Atendimento" });
  expect(within(withoutTimes).queryByRole("heading", { name: "Tempos" })).not.toBeInTheDocument();
});

test("médico administrador abre nos próprios números e alcança a clínica inteira", async () => {
  session = sessionOf("Doctor", true);
  const user = userEvent.setup();
  renderPage();

  const select = await screen.findByRole("combobox", { name: "Médico" });
  await screen.findByRole("region", { name: "Atendimento" });
  await waitFor(() => expect(select).toHaveValue("user-1"));
  expect(indicatorCalls()).toEqual([`/indicators?${lastMonth}&doctorId=user-1`]);
  expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Todos os médicos",
    "Dra. Marina Lopes",
    "Dr. André Costa",
  ]);
  expect(screen.queryByRole("region", { name: "Por médico" })).not.toBeInTheDocument();

  await user.selectOptions(select, "Todos os médicos");

  const byDoctor = await screen.findByRole("region", { name: "Por médico" });
  expect(indicatorCalls().at(-1)).toBe(`/indicators?${lastMonth}`);
  expect(screen.getByText("1 a 30 de novembro de 2026 · Todos os médicos")).toBeVisible();
  const rows = within(byDoctor).getAllByRole("row").map((row) => row.textContent?.replace(/\u00a0/g, " "));
  expect(rows).toEqual([
    "MédicoPacientes atendidosConsultas realizadasFaturamentoParte do total",
    "Dra. Marina Lopes92112R$ 27.655100%",
    "Dr. André Costa4051R$ 00%",
  ]);

  await user.selectOptions(select, "Dr. André Costa");
  await waitFor(() =>
    expect(indicatorCalls().at(-1)).toBe(`/indicators?${lastMonth}&doctorId=user-2`),
  );
  expect(await screen.findByText("1 a 30 de novembro de 2026 · Dr. André Costa")).toBeVisible();
});

test("administração sem agenda própria abre na clínica inteira e escolhe o médico ao definir valores", async () => {
  session = sessionOf("Secretary", true);
  const user = userEvent.setup();
  renderPage();

  expect(await screen.findByRole("region", { name: "Por médico" })).toBeVisible();
  expect(indicatorCalls()).toEqual([`/indicators?${lastMonth}`]);
  expect(screen.getByRole("combobox", { name: "Médico" })).toHaveValue("todos");

  await user.click(screen.getByRole("button", { name: "Valores da consulta" }));
  const dialog = await screen.findByRole("dialog", { name: "Valores da consulta" });
  expect(within(dialog).getByLabelText("Médico")).toHaveValue("");
  expect(
    within(dialog).getByText("Escolha um médico para ver e definir os valores dele."),
  ).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "Salvar valores" })).toBeDisabled();
});

test("médico pedido na URL que não é da clínica é ignorado", async () => {
  session = sessionOf("Doctor", true);
  initialSearch = "?medico=user-de-outra-clinica";
  renderPage();

  await screen.findByRole("region", { name: "Atendimento" });
  expect(indicatorCalls()).toEqual([`/indicators?${lastMonth}&doctorId=user-1`]);
});

test("trocar o período refaz o pedido com o intervalo e a comparação novos", async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByRole("region", { name: "Atendimento" });

  await user.click(screen.getByRole("button", { name: "Este mês" }));

  await waitFor(() =>
    expect(indicatorCalls().at(-1)).toBe(
      "/indicators?from=2026-12-01&to=2026-12-04&compareFrom=2026-11-01&compareTo=2026-11-04&doctorId=user-1",
    ),
  );
  expect(await screen.findByText("1 a 4 de dezembro de 2026 · Seus atendimentos")).toBeVisible();
});

test("personalizado parte do período em tela e aceita outras datas", async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByRole("region", { name: "Atendimento" });

  await user.click(screen.getByRole("button", { name: "Personalizado" }));

  const from = screen.getByLabelText("De");
  expect(from).toHaveValue("2026-11-01");
  expect(screen.getByLabelText("Até")).toHaveValue("2026-11-30");

  await user.clear(from);
  await user.type(from, "2026-11-10");
  await waitFor(() =>
    expect(indicatorCalls().at(-1)).toBe(
      "/indicators?from=2026-11-10&to=2026-11-30&compareFrom=2026-10-20&compareTo=2026-11-09&doctorId=user-1",
    ),
  );
});

test("período personalizado inválido mostra o motivo e não consulta a API", async () => {
  initialSearch = "?periodo=personalizado&de=2026-11-20&ate=2026-11-10";
  renderPage();

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "A data inicial deve ser anterior ou igual à final.",
  );
  expect(indicatorCalls()).toEqual([]);
  expect(screen.queryByRole("region", { name: "Atendimento" })).not.toBeInTheDocument();
});

test("falha ao carregar oferece tentar de novo", async () => {
  const user = userEvent.setup();
  let fail = true;
  indicatorsResponse = () => {
    if (fail) throw new Error("fora do ar");
    return indicators();
  };
  renderPage();

  expect(await screen.findByText("Não foi possível carregar os indicadores.")).toBeVisible();
  fail = false;
  await user.click(screen.getByRole("button", { name: /Tentar/ }));
  expect(await screen.findByRole("region", { name: "Atendimento" })).toBeVisible();
});
