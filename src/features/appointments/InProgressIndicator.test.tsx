import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Appointment } from "../../api/types";
import { InProgressIndicator } from "./InProgressIndicator";

const { authState, requestMock, routerState } = vi.hoisted(() => ({
  authState: { clinicRole: "Doctor" as "Doctor" | "Nurse" | "Secretary" },
  requestMock: vi.fn(),
  routerState: { pathname: "/app/pacientes" },
}));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    request: requestMock,
    session: {
      userId: "doctor-1",
      clinicId: "clinic-1",
      userClinicId: "uc-1",
      clinicRole: authState.clinicRole,
      isAdmin: false,
    },
  }),
}));

vi.mock("../../app/navigation", () => ({
  Link: ({ to, children, className, onClick }: {
    to: string;
    children: ReactNode;
    className?: string;
    onClick?: () => void;
  }) => (
    <a
      href={to}
      className={className}
      onClick={(event) => {
        event.preventDefault();
        onClick?.();
      }}
    >
      {children}
    </a>
  ),
  useLocation: () => ({ pathname: routerState.pathname, state: null }),
}));

// 15:00 em São Paulo.
const now = new Date("2026-12-02T18:00:00Z");

function open(overrides: Partial<Appointment>): Appointment {
  return {
    id: "appointment-1",
    patientId: "patient-1",
    patientName: "Marina Lopes",
    doctorUserId: "doctor-1",
    startUtc: "2026-12-02T17:30:00Z",
    endUtc: "2026-12-02T18:00:00Z",
    type: "InPerson",
    status: "InProgress",
    notes: null,
    createdAtUtc: "2026-11-30T12:00:00Z",
    actualStartUtc: "2026-12-02T17:47:26Z",
    ...overrides,
  };
}

let inProgress: Appointment[];

function renderIndicator() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <InProgressIndicator />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  authState.clinicRole = "Doctor";
  routerState.pathname = "/app/pacientes";
  inProgress = [];
  requestMock.mockReset();
  requestMock.mockImplementation((path: string) => {
    if (path === "/appointments/in-progress") return Promise.resolve(inProgress);
    if (path === "/clinics/current") return Promise.resolve({ timeZoneId: "America/Sao_Paulo" });
    if (path === "/clinics/clinic-1/members/summary") {
      return Promise.resolve([
        { userClinicId: "uc-1", userId: "doctor-1", displayName: "Dra. Helena Costa", role: "Doctor" },
        { userClinicId: "uc-2", userId: "doctor-2", displayName: "Dr. Caio Prado", role: "Doctor" },
      ]);
    }
    return Promise.reject(new Error(`rota inesperada: ${path}`));
  });
});

afterEach(() => vi.useRealTimers());

test("médico com um atendimento aberto vê o paciente, o tempo e a volta ao atendimento", async () => {
  inProgress = [open({})];
  renderIndicator();

  const link = await screen.findByRole("link", { name: /Marina Lopes/ });
  expect(link).toHaveAttribute("href", "/app/consultas/appointment-1");
  expect(link).toHaveTextContent("Em atendimento · 12:34");
  expect(link).toHaveTextContent("Voltar ao atendimento");
});

test("médico sem atendimento aberto não vê indicador", async () => {
  renderIndicator();

  await waitFor(() => expect(requestMock).toHaveBeenCalledWith("/appointments/in-progress"));
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("na tela do próprio atendimento o indicador some", async () => {
  inProgress = [open({})];
  routerState.pathname = "/app/consultas/appointment-1";
  renderIndicator();

  await waitFor(() => expect(requestMock).toHaveBeenCalledWith("/appointments/in-progress"));
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

test("atendimento aberto há horas troca o relógio por um aviso com a hora da abertura", async () => {
  inProgress = [open({ actualStartUtc: "2026-12-01T19:40:00Z", startUtc: "2026-12-01T19:30:00Z" })];
  renderIndicator();

  const link = await screen.findByRole("link", { name: /Marina Lopes/ });
  expect(link).toHaveTextContent("Atendimento aberto desde ontem, 16:40");
  expect(link).not.toHaveTextContent("Em atendimento ·");
});

test("médico com dois atendimentos abertos escolhe para qual voltar", async () => {
  inProgress = [
    open({ id: "appointment-0", patientName: "Rui Sales", actualStartUtc: "2026-12-01T19:40:00Z" }),
    open({}),
  ];
  const user = userEvent.setup();
  renderIndicator();

  const trigger = await screen.findByRole("button", { name: /2 atendimentos em andamento/ });
  expect(trigger).toHaveTextContent("Um deles aberto desde ontem, 16:40");
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  await user.click(trigger);

  const menu = screen.getByRole("group", { name: "Voltar ao atendimento" });
  const links = within(menu).getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "/app/consultas/appointment-0",
    "/app/consultas/appointment-1",
  ]);
  expect(links[0]).toHaveTextContent("Rui Sales");
  expect(links[0]).toHaveTextContent("Aberto desde ontem, 16:40");
  expect(links[1]).toHaveTextContent("Em atendimento · 12:34");

  await user.keyboard("{Escape}");
  expect(screen.queryByRole("group", { name: "Voltar ao atendimento" })).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

test("a equipe vê quantos médicos estão atendendo e, na lista, cada médico com o paciente", async () => {
  authState.clinicRole = "Nurse";
  inProgress = [
    open({ id: "appointment-9", doctorUserId: "doctor-2", patientName: "Rui Sales", type: "Teleconsultation", actualStartUtc: "2026-12-02T17:12:00Z" }),
    open({}),
  ];
  const user = userEvent.setup();
  renderIndicator();

  await user.click(await screen.findByRole("button", { name: "2 médicos em atendimento" }));

  const menu = screen.getByRole("group", { name: "Em atendimento agora" });
  const [caio, helena] = within(menu).getAllByRole("link");
  expect(caio).toHaveTextContent("Dr. Caio Prado");
  expect(caio).toHaveTextContent("com Rui Sales");
  expect(caio).toHaveTextContent("há 48 min");
  expect(within(caio).getByLabelText("Teleconsulta")).toBeInTheDocument();
  expect(caio).toHaveAttribute("href", "/app/agenda?doctorId=doctor-2");
  expect(helena).toHaveTextContent("Dra. Helena Costa");
  expect(helena).toHaveTextContent("com Marina Lopes");
  expect(helena).toHaveTextContent("há 12 min");

  // Escolher um médico fecha a lista.
  await user.click(caio);
  expect(screen.queryByRole("group", { name: "Em atendimento agora" })).not.toBeInTheDocument();
});

test("a equipe vê um atendimento esquecido aberto com a hora e a agenda do dia em que foi marcado", async () => {
  authState.clinicRole = "Secretary";
  inProgress = [open({ actualStartUtc: "2026-12-01T19:40:00Z", startUtc: "2026-12-01T19:30:00Z" })];
  const user = userEvent.setup();
  renderIndicator();

  await user.click(await screen.findByRole("button", { name: "1 médico em atendimento" }));

  const entry = within(screen.getByRole("group", { name: "Em atendimento agora" })).getByRole("link");
  expect(entry).toHaveTextContent("aberto desde ontem, 16:40");
  expect(entry).toHaveAttribute("href", "/app/agenda?doctorId=doctor-1&date=2026-12-01");
});

test("sem ninguém atendendo, a equipe vê isso dito na barra e na lista", async () => {
  authState.clinicRole = "Secretary";
  const user = userEvent.setup();
  renderIndicator();

  await user.click(await screen.findByRole("button", { name: "Ninguém em atendimento" }));

  expect(screen.getByText("Nenhum médico em atendimento agora.")).toBeVisible();
});
