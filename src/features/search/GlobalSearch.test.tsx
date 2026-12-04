import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PropsWithChildren } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import type { AuthResponse, Member, PatientListItem } from "../../api/types";
import { GlobalSearch } from "./GlobalSearch";

const { navigate, requestMock } = vi.hoisted(() => ({
  navigate: vi.fn(),
  requestMock: vi.fn(),
}));

const session: AuthResponse = {
  userId: "u-1",
  email: "recepcao@example.test",
  clinicId: "c-1",
  clinicName: "Clínica Centro",
  userClinicId: "uc-1",
  clinicRole: "Secretary",
  isAdmin: false,
  roles: ["Secretary"],
  name: "Camila Duarte",
  phone: "+5511999999999",
  availableClinics: [{
    userClinicId: "uc-1",
    clinicId: "c-1",
    clinicName: "Clínica Centro",
    role: "Secretary",
    isAdmin: false,
  }],
  tokens: {
    accessToken: "token",
    refreshToken: "refresh",
    accessTokenExpiresAtUtc: "2099-01-01T00:00:00Z",
  },
};
let activeSession: AuthResponse = session;

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ request: requestMock, session: activeSession }),
}));

vi.mock("../../app/navigation", () => ({
  useNavigate: () => navigate,
}));

function patient(
  overrides: Partial<PatientListItem> & Pick<PatientListItem, "id" | "name">,
): PatientListItem {
  return {
    phone: "+5511988887777",
    birthDate: "1990-03-10",
    isActive: true,
    lastAppointmentUtc: null,
    nextAppointmentUtc: null,
    nextAppointmentType: null,
    situation: "EmAcompanhamento",
    ...overrides,
  };
}

const patients: PatientListItem[] = [
  patient({ id: "p1", name: "Mariana Souza Almeida" }),
  patient({ id: "p2", name: "Marcos Vinícius Teles" }),
];
const members: Member[] = [
  {
    userClinicId: "uc-d1",
    userId: "d1",
    displayName: "Dra. Helena Costa",
    role: "Doctor",
    isAdmin: false,
    specialty: "Cardiologia",
    defaultAppointmentDurationMinutes: 30,
  },
];

const store = new Map<string, string>();

function Harness({ children }: PropsWithChildren) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function renderSearch() {
  render(
    <Harness>
      <GlobalSearch />
    </Harness>,
  );
  return screen.getByRole("combobox", { name: "Busca global" });
}

beforeEach(() => {
  activeSession = session;
  navigate.mockClear();
  store.clear();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, String(value)),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
      key: (index: number) => [...store.keys()][index] ?? null,
      get length() {
        return store.size;
      },
    },
  });
  requestMock.mockImplementation(async (path: string) => {
    if (path.startsWith("/patients")) return patients;
    if (path === "/clinics/c-1/members/summary") return members;
    throw new Error(`Unexpected request: ${path}`);
  });
});

test("agrupa pacientes e médicos e destaca o trecho digitado", async () => {
  const user = userEvent.setup();
  const search = renderSearch();

  await user.type(search, "ma");

  const patientOption = await screen.findByRole("option", {
    name: /Paciente Mariana Souza Almeida/,
  });
  expect(patientOption).toHaveTextContent("36 anos");
  expect(patientOption).toHaveTextContent("Cadastro");
  expect(screen.getByText("Pacientes")).toBeVisible();

  await user.clear(search);
  await user.type(search, "cardio");
  const doctorOption = await screen.findByRole("option", {
    name: /Médico Dra\. Helena Costa/,
  });
  expect(doctorOption).toHaveTextContent("Agenda");
  expect(screen.getByText("Médicos")).toBeVisible();
});

test("secretaria abre o cadastro demográfico e passa a oferecê-lo em Recentes", async () => {
  const user = userEvent.setup();
  const search = renderSearch();

  await user.type(search, "mariana");
  await user.click(
    await screen.findByRole("option", { name: /Mariana Souza Almeida/ }),
  );

  expect(navigate).toHaveBeenCalledWith("/app/pacientes/p1/editar");
  expect(search).toHaveValue("");

  await user.click(search);
  const recent = await screen.findByRole("option", {
    name: /Mariana Souza Almeida\. Paciente · aberto hoje/,
  });
  expect(recent).toBeVisible();
  expect(screen.getByText("Recentes")).toBeVisible();
});

test("escolher o médico abre a agenda dele", async () => {
  const user = userEvent.setup();
  const search = renderSearch();

  await user.type(search, "helena");
  await user.click(await screen.findByRole("option", { name: /Helena Costa/ }));

  expect(navigate).toHaveBeenCalledWith("/app/agenda?doctorId=d1");
});

test("médico não encontra agendas de colegas pela busca", async () => {
  activeSession = {
    ...session,
    clinicRole: "Doctor",
    roles: ["Doctor"],
  };
  const user = userEvent.setup();
  const search = renderSearch();

  await user.type(search, "cardio");

  expect(await screen.findByText(/Nenhum resultado para/)).toBeVisible();
  expect(
    screen.queryByRole("option", { name: /Helena Costa/ }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Médicos")).not.toBeInTheDocument();
});

test("sem paciente correspondente, oferece o cadastro com o nome preenchido", async () => {
  const user = userEvent.setup();
  const search = renderSearch();

  await user.type(search, "Beatriz Nogueira");

  expect(
    await screen.findByText("Nenhum resultado para “Beatriz Nogueira”."),
  ).toBeVisible();
  await user.click(
    screen.getByRole("option", {
      name: 'Cadastrar “Beatriz Nogueira” como novo paciente',
    }),
  );

  expect(navigate).toHaveBeenCalledWith(
    "/app/pacientes/novo?nome=Beatriz%20Nogueira",
  );
});

test("teclado percorre os resultados e o Enter abre o destacado", async () => {
  const user = userEvent.setup();
  const search = renderSearch();

  await user.type(search, "ma");
  await screen.findByRole("option", { name: /Marcos Vinícius Teles/ });

  // Sem navegar, o Enter abre o primeiro; a seta desce para o segundo.
  await user.keyboard("{ArrowDown}{ArrowDown}");
  const [first, second] = screen.getAllByRole("option");
  expect(first).toHaveAttribute("aria-selected", "false");
  expect(second).toHaveAttribute("aria-selected", "true");
  expect(search).toHaveAttribute(
    "aria-activedescendant",
    second.getAttribute("id"),
  );

  await user.keyboard("{Enter}");
  expect(navigate).toHaveBeenCalledWith("/app/pacientes/p1/editar");
});

test("Esc fecha o dropdown sem apagar o termo", async () => {
  const user = userEvent.setup();
  const search = renderSearch();

  await user.type(search, "ma");
  expect(await screen.findByRole("listbox")).toBeVisible();

  await user.keyboard("{Escape}");
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(search).toHaveValue("ma");
});

test("⌘K traz o foco para a busca de qualquer lugar da tela", async () => {
  const user = userEvent.setup();
  const search = renderSearch();
  expect(search).not.toHaveFocus();

  await user.keyboard("{Meta>}k{/Meta}");
  expect(search).toHaveFocus();
});

test("Ctrl+K também traz o foco para a busca, para quem não tem a tecla ⌘", async () => {
  const user = userEvent.setup();
  const search = renderSearch();
  expect(search).not.toHaveFocus();

  await user.keyboard("{Control>}k{/Control}");
  expect(search).toHaveFocus();
});

test.each([
  [
    "Windows",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Ctrl+K",
  ],
  [
    "Linux",
    "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
    "Ctrl+K",
  ],
  [
    "macOS",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
    "⌘K",
  ],
])("a dica do atalho no %s mostra a tecla daquele teclado", (_system, userAgent, label) => {
  const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  try {
    renderSearch();
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByText(label === "⌘K" ? "Ctrl+K" : "⌘K")).not.toBeInTheDocument();
  } finally {
    agent.mockRestore();
  }
});

test("enquanto o índice carrega não oferece cadastrar duplicado", async () => {
  let releasePatients: (value: PatientListItem[]) => void = () => undefined;
  requestMock.mockImplementation(async (path: string) => {
    if (path === "/clinics/c-1/members/summary") return members;
    return new Promise<PatientListItem[]>((resolve) => {
      releasePatients = resolve;
    });
  });
  const user = userEvent.setup();
  const search = renderSearch();

  await user.type(search, "mariana");
  expect(
    await screen.findByText("Carregando pacientes e médicos…"),
  ).toBeVisible();
  expect(screen.queryByRole("option")).not.toBeInTheDocument();

  releasePatients(patients);
  await waitFor(() =>
    expect(
      screen.getByRole("option", { name: /Mariana Souza Almeida/ }),
    ).toBeVisible(),
  );
});
