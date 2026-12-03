import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { Clinic, PatientListItem } from "../../api/types";
import { PatientsPage } from "./PatientsPage";

const { authState, requestMock, navigateMock, routerState } = vi.hoisted(() => ({
  authState: { clinicRole: "Doctor" as "Doctor" | "Nurse" | "Secretary", isAdmin: false },
  requestMock: vi.fn(),
  navigateMock: vi.fn(),
  routerState: { search: "" },
}));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    request: requestMock,
    session: {
      clinicId: "c-1",
      userClinicId: "uc-1",
      clinicRole: authState.clinicRole,
      isAdmin: authState.isAdmin,
      roles: [authState.clinicRole],
    },
  }),
}));
vi.mock("../../app/navigation", () => ({
  useNavigate: () => navigateMock,
  useSearchParams: () => [
    new URLSearchParams(routerState.search),
    vi.fn(),
  ],
}));

const clinic: Clinic = {
  id: "c-1",
  name: "Clínica Teste",
  timeZoneId: "America/Sao_Paulo",
  phone: null,
  address: null,
  plan: "Clinic",
  subscriptionStatus: "Active",
  maxDoctors: null,
  createdAtUtc: "2026-01-01T00:00:00Z",
};

function makePatient(overrides: Partial<PatientListItem>): PatientListItem {
  return {
    id: crypto.randomUUID(),
    name: "Paciente Teste",
    phone: "+5511999990000",
    birthDate: "1984-03-12",
    isActive: true,
    lastAppointmentUtc: "2026-08-03T14:00:00Z",
    nextAppointmentUtc: "2026-08-20T17:00:00Z",
    nextAppointmentType: "Teleconsultation",
    situation: "EmAcompanhamento",
    ...overrides,
  };
}

const patients: PatientListItem[] = [
  makePatient({ name: "Mohammad Jaber" }),
  makePatient({
    name: "Fernanda Costa",
    situation: "NovoPaciente",
    lastAppointmentUtc: null,
    nextAppointmentUtc: null,
    nextAppointmentType: null,
  }),
  makePatient({
    name: "Helena Martins",
    situation: "Inativo",
    isActive: false,
    nextAppointmentUtc: null,
    nextAppointmentType: null,
  }),
];

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <PatientsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  authState.clinicRole = "Doctor";
  authState.isAdmin = false;
  requestMock.mockReset();
  navigateMock.mockReset();
  routerState.search = "";
  requestMock.mockImplementation((path: string) => {
    if (path.startsWith("/clinics/current")) return Promise.resolve(clinic);
    if (path.startsWith("/patients")) return Promise.resolve(patients);
    return Promise.reject(new Error(`rota inesperada: ${path}`));
  });
});

test("lista pacientes com resumo, contador e badges de situação", async () => {
  renderPage();

  expect(
    await screen.findByRole("button", {
      name: "Abrir detalhes de Mohammad Jaber",
    }),
  ).toBeVisible();

  // Ordenação alfabética pt-BR.
  const rows = screen.getAllByRole("button", { name: /Abrir detalhes de/ });
  expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual([
    "Abrir detalhes de Fernanda Costa",
    "Abrir detalhes de Helena Martins",
    "Abrir detalhes de Mohammad Jaber",
  ]);

  expect(screen.getByText("3 de 3")).toBeVisible();

  const mohammad = rows[2];
  // A linha não tem círculo de iniciais nem foto: começa pelo nome.
  expect(within(mohammad).queryByText("MJ")).not.toBeInTheDocument();
  expect(within(mohammad).queryByRole("img", { name: /Foto/ })).not.toBeInTheDocument();
  expect(within(mohammad).getByText("+5511999990000")).toBeVisible();
  // 14:00 UTC → 11:00 em São Paulo.
  expect(within(mohammad).getByText("03/08/2026")).toBeVisible();
  expect(within(mohammad).getByText("20/08 · 14:00")).toBeVisible();
  expect(within(mohammad).getByLabelText("Teleconsulta")).toBeInTheDocument();
  expect(within(mohammad).getByText("Em acompanhamento")).toBeVisible();

  expect(within(rows[0]).getByText("Novo paciente")).toBeVisible();
  expect(within(rows[1]).getByText("Inativo")).toBeVisible();
});

test("chips filtram por situação e atualizam o contador", async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText("3 de 3");

  await user.click(screen.getByRole("button", { name: "Novos · 1" }));

  expect(screen.getByText("1 de 3")).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Abrir detalhes de Fernanda Costa" }),
  ).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Abrir detalhes de Helena Martins" }),
  ).not.toBeInTheDocument();
});

test("termo da URL filtra a lista e o vazio oferece cadastro", async () => {
  routerState.search = "search=ninguém";
  const user = userEvent.setup();
  renderPage();

  expect(
    await screen.findByText("Nenhum paciente encontrado para “ninguém”."),
  ).toBeVisible();

  await user.click(
    screen.getByRole("button", { name: "+ Cadastrar novo paciente" }),
  );
  expect(navigateMock).toHaveBeenCalledWith("/app/pacientes/novo");
});

test("clique na linha abre os detalhes do paciente", async () => {
  const user = userEvent.setup();
  renderPage();

  await user.click(
    await screen.findByRole("button", {
      name: "Abrir detalhes de Fernanda Costa",
    }),
  );

  const fernanda = patients[1];
  expect(navigateMock).toHaveBeenCalledWith(`/app/pacientes/${fernanda.id}`);
});

test("secretaria administradora abre somente os dados demográficos", async () => {
  authState.clinicRole = "Secretary";
  authState.isAdmin = true;
  const user = userEvent.setup();
  renderPage();

  await user.click(
    await screen.findByRole("button", {
      name: "Editar dados de Fernanda Costa",
    }),
  );

  const fernanda = patients[1];
  expect(navigateMock).toHaveBeenCalledWith(
    `/app/pacientes/${fernanda.id}/editar`,
  );
});

test("erro na listagem oferece tentar novamente", async () => {
  requestMock.mockImplementation((path: string) => {
    if (path.startsWith("/clinics/current")) return Promise.resolve(clinic);
    return Promise.reject(new Error("falhou"));
  });
  renderPage();

  await waitFor(() =>
    expect(
      screen.getByText("Não foi possível carregar os pacientes."),
    ).toBeVisible(),
  );
  expect(
    screen.getByRole("button", { name: /Tentar novamente/ }),
  ).toBeVisible();
});

test("médico vê quem ainda não compartilhou os dados com ele", async () => {
  requestMock.mockImplementation((path: string) => {
    if (path.startsWith("/clinics/current")) return Promise.resolve(clinic);
    if (path.startsWith("/patients")) {
      return Promise.resolve([
        makePatient({ name: "Ana Souza", sharingStatus: "AwaitingPatient" }),
        makePatient({ name: "Bruno Lima", sharingStatus: "NotShared" }),
        makePatient({ name: "Carla Dias", sharingStatus: "Shared" }),
      ]);
    }
    return Promise.reject(new Error(`rota inesperada: ${path}`));
  });
  renderPage();

  // Na linha só aparece o ícone: o estado vai no nome acessível e no tooltip.
  const awaiting = await screen.findByRole("button", {
    name: "Abrir detalhes de Ana Souza, aguardando autorização",
  });
  expect(within(awaiting).getByText("Aguardando autorização")).toBeInTheDocument();
  expect(
    within(awaiting).getByText(/paciente ainda não respondeu/),
  ).toBeInTheDocument();

  const notShared = screen.getByRole("button", {
    name: "Abrir detalhes de Bruno Lima, sem compartilhamento",
  });
  expect(within(notShared).getByText("Sem compartilhamento")).toBeInTheDocument();

  // Compartilhamento concedido não leva marca.
  const shared = screen.getByRole("button", {
    name: "Abrir detalhes de Carla Dias",
  });
  expect(within(shared).queryByText(/autorização|compartilhamento/)).toBeNull();
});
