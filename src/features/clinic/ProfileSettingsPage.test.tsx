import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PropsWithChildren } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import type {
  CurrentUser,
  DoctorSchedule,
  UserClinicHealthcarePlans,
} from "../../api/types";
import { UnsavedChangesProvider } from "../../app/unsavedChanges";
import {
  ProfileAvailabilityPage,
  ProfileEditPage,
  ProfilePlansPage,
  ProfileSettingsPage,
} from "./profileSettingsPages";

const doctorId = "11111111-1111-1111-1111-111111111111";
const ownPlansPath = "/clinics/clinic-1/members/membership-1/healthcare-plans";
let requestMock = vi.fn();
let profile: CurrentUser;
let isAdmin = false;
let ownPlans: UserClinicHealthcarePlans;

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    session: {
      userId: doctorId,
      clinicId: "clinic-1",
      userClinicId: "membership-1",
      clinicRole: profile.role,
      isAdmin,
    },
    request: requestMock,
    updateSessionName: vi.fn(),
  }),
}));

const schedule: DoctorSchedule = {
  doctorUserId: doctorId,
  slotDurationMinutes: 30,
  blocks: [],
  intervals: [
    { id: "interval-1", dayOfWeek: "Monday", startLocal: "08:00:00", endLocal: "12:00:00" },
  ],
};

/** "Editar perfil" é uma tela à parte, com endereço próprio. */
function renderEditPage() {
  window.history.replaceState({}, "", "/app/configuracoes/perfil/editar");
  return render(<Harness><ProfileEditPage /></Harness>);
}

/** Salvar volta para a visão geral de Meu perfil e leva o aviso de sucesso. */
async function expectSavedAndBackToProfile() {
  await waitFor(() => expect(window.location.pathname).toBe("/app/configuracoes/perfil"));
  expect(window.history.state).toMatchObject({ notice: "Perfil atualizado." });
}

function Harness({ children }: PropsWithChildren) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>
      <UnsavedChangesProvider>{children}</UnsavedChangesProvider>
    </QueryClientProvider>
  );
}

function requestedPaths() {
  return requestMock.mock.calls.map(([path]) => String(path));
}

beforeEach(() => {
  // As abas usam o roteador real: a aba atual sai do endereço.
  window.history.replaceState({}, "", "/app/configuracoes/perfil");
  profile = {
    userId: doctorId,
    email: "marina@example.test",
    phone: "+5511999999999",
    name: "Dra. Marina Lopes",
    role: "Doctor",
    isAdmin: false,
    medicalLicense: "12345",
    medicalLicenseState: "SP",
    specialty: "Gastroenterologia",
    rqe: "54321",
  };
  isAdmin = false;
  ownPlans = {
    userClinicId: "membership-1",
    mode: "ClinicDefault",
    healthcarePlanIds: ["plan-unimed"],
  };
  requestMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === "/healthcare-plans") {
      return [
        { id: "plan-unimed", name: "Unimed" },
        { id: "plan-amil", name: "Amil" },
      ];
    }
    if (path === "/clinics/current/healthcare-plans") {
      return {
        healthcarePlanIds: ["plan-unimed", "plan-amil"],
        defaultHealthcarePlanIds: ["plan-unimed"],
      };
    }
    if (path === ownPlansPath) {
      if (init?.method !== "PUT") return ownPlans;
      const body = JSON.parse(String(init.body));
      return { ...ownPlans, mode: body.mode, healthcarePlanIds: body.healthcarePlanIds };
    }
    if (path === "/users/me") return profile;
    if (path === "/clinics/current") return { timeZoneId: "America/Sao_Paulo" };
    if (path === `/doctors/${doctorId}/schedule`) {
      return init?.method === "PUT"
        ? { ...schedule, intervals: [] }
        : schedule;
    }
    throw new Error(`Rota inesperada: ${path}`);
  });
});

test("médico navega por Visão geral, Disponibilidade e Convênios, com a visão geral como entrada", async () => {
  render(<Harness><ProfileSettingsPage /></Harness>);

  const tabs = within(screen.getByRole("navigation", { name: "Seções do perfil" }));
  expect(tabs.getByRole("link", { name: "Visão geral" })).toHaveAttribute("aria-current", "page");
  expect(tabs.queryByRole("link", { name: "Conta" })).not.toBeInTheDocument();
  expect(tabs.getByRole("link", { name: "Disponibilidade" })).toHaveAttribute(
    "href",
    "/app/configuracoes/perfil/disponibilidade",
  );
  expect(tabs.getByRole("link", { name: "Convênios" })).toHaveAttribute(
    "href",
    "/app/configuracoes/perfil/convenios",
  );

  // A visão geral é só leitura: a edição fica em "Editar perfil", em tela própria.
  expect(screen.getByRole("link", { name: "Editar perfil" })).toHaveAttribute(
    "href",
    "/app/configuracoes/perfil/editar",
  );
  const clinicData = await screen.findByRole("region", { name: "Dados nesta clínica" });
  expect(within(clinicData).getByText("marina@example.test")).toBeVisible();
  expect(within(clinicData).getByText("Médico")).toBeVisible();
  const doctor = screen.getByRole("region", { name: "Perfil médico nesta clínica" });
  expect(within(doctor).getByText("12345 · SP")).toBeVisible();
  expect(within(doctor).getByText("Gastroenterologia")).toBeVisible();
  expect(screen.queryByLabelText("Registro profissional")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Salvar perfil" })).not.toBeInTheDocument();

  // Semana e convênios aparecem resumidos, com o atalho para a aba de cada um.
  const availability = screen.getByRole("region", { name: "Disponibilidade" });
  expect(await within(availability).findByText("08:00–12:00")).toBeVisible();
  expect(within(availability).getByText("Segunda-feira")).toBeVisible();
  const plans = screen.getByRole("region", { name: "Convênios aceitos" });
  expect(await within(plans).findByText("Unimed")).toBeVisible();
  expect(within(plans).queryByText("Amil")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Disponibilidade de atendimento" }),
  ).not.toBeInTheDocument();
  expect(requestedPaths()).toContain(ownPlansPath);
});

test("a visão geral mostra o aviso deixado por Editar perfil e não o repete", async () => {
  window.history.replaceState({ notice: "Perfil atualizado." }, "", "/app/configuracoes/perfil");
  render(<Harness><ProfileSettingsPage /></Harness>);

  expect(await screen.findByText("Perfil atualizado.")).toBeVisible();
  // Lido uma vez: recarregar a página não traz o aviso de volta.
  expect(window.history.state?.notice).toBeUndefined();
});

test("Editar perfil segue o formulário de Editar vínculo: título, seções em cartão e ações", async () => {
  renderEditPage();

  expect(await screen.findByRole("heading", { level: 1, name: "Editar perfil" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Voltar para Meu perfil" })).toHaveAttribute(
    "href",
    "/app/configuracoes/perfil",
  );
  // Médico: identificação e perfil médico num cartão só, ao lado da coluna da foto.
  const card = await screen.findByRole("region", { name: "Identificação e perfil médico" });
  expect(within(card).getByLabelText("Nome")).toHaveValue("Dra. Marina Lopes");
  expect(within(card).getByLabelText("E-mail nesta clínica")).toHaveAttribute("readonly");
  expect(within(card).getByLabelText("Registro profissional")).toHaveValue("12345");
  expect(within(card).getByLabelText("Especialidade")).toHaveValue("Gastroenterologia");
  expect(within(card).getByRole("button", { name: "Tirar foto" })).toBeVisible();
  expect(screen.queryByRole("region", { name: "Perfil médico nesta clínica" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Salvar perfil" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Cancelar" })).toBeVisible();
});

test("quem não é médico edita só a identificação, com a foto, e vê o aviso de perfil médico", async () => {
  profile = { ...profile, role: "Secretary", medicalLicense: null, specialty: null, rqe: null };
  renderEditPage();

  const identity = await screen.findByRole("region", { name: "Identificação" });
  expect(within(identity).getByLabelText("Nome")).toHaveValue("Dra. Marina Lopes");
  expect(within(identity).getByRole("button", { name: "Enviar arquivo" })).toBeVisible();
  expect(screen.queryByLabelText("Registro profissional")).not.toBeInTheDocument();
  expect(screen.getByText(/não possui atuação médica/i)).toBeVisible();
});

test("a especialidade é uma lista do CFM e a gravada fora dela não se perde ao salvar", async () => {
  const user = userEvent.setup();
  profile = { ...profile, specialty: "Hepatologia" };
  requestMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/users/me" && init?.method === "PUT") {
      return { ...profile, ...JSON.parse(String(init.body)) };
    }
    if (path === "/users/me") return profile;
    throw new Error(`Rota inesperada: ${path}`);
  });
  renderEditPage();

  const specialty = await screen.findByLabelText("Especialidade");
  await waitFor(() => expect(specialty).toHaveValue("Hepatologia"));
  expect(within(specialty).getByRole("option", { name: "Cardiologia" })).toBeInTheDocument();

  await user.type(screen.getByLabelText("Nome"), " Silva");
  await user.click(screen.getByRole("button", { name: "Salvar perfil" }));
  await expectSavedAndBackToProfile();

  const save = requestMock.mock.calls.find(([, init]) => init?.method === "PUT");
  expect(JSON.parse(String(save?.[1]?.body))).toMatchObject({
    name: "Dra. Marina Lopes Silva",
    specialty: "Hepatologia",
  });
});

test("a região do registro é a lista de UFs e a gravada fora dela não se perde ao salvar", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/users/me" && init?.method === "PUT") {
      return { ...profile, ...JSON.parse(String(init.body)) };
    }
    if (path === "/users/me") return profile;
    throw new Error(`Rota inesperada: ${path}`);
  });
  const { unmount } = renderEditPage();

  const region = await screen.findByLabelText("Região do registro");
  await waitFor(() => expect(region).toHaveValue("SP"));
  expect(within(region).getAllByRole("option")).toHaveLength(28);
  expect(within(region).getByRole("option", { name: "SP - São Paulo" })).toBeInTheDocument();

  await user.selectOptions(region, "RJ");
  await user.click(screen.getByRole("button", { name: "Salvar perfil" }));
  await expectSavedAndBackToProfile();
  const save = requestMock.mock.calls.find(([, init]) => init?.method === "PUT");
  expect(JSON.parse(String(save?.[1]?.body))).toMatchObject({ medicalLicenseState: "RJ" });
  unmount();

  // Região gravada que não é UF: continua na lista e volta igual para a API.
  profile = { ...profile, medicalLicenseState: "LX" };
  requestMock.mockClear();
  renderEditPage();
  const foreign = await screen.findByLabelText("Região do registro");
  await waitFor(() => expect(foreign).toHaveValue("LX"));
  await user.type(screen.getByLabelText("Nome"), " Silva");
  await user.click(screen.getByRole("button", { name: "Salvar perfil" }));
  await expectSavedAndBackToProfile();
  const second = requestMock.mock.calls.find(([, init]) => init?.method === "PUT");
  expect(JSON.parse(String(second?.[1]?.body))).toMatchObject({ medicalLicenseState: "LX" });
});

test("registro de outro país mantém a região em texto livre; o do Brasil usa a lista", async () => {
  const user = userEvent.setup();
  profile = { ...profile, medicalLicenseState: "LISBOA", medicalLicenseCountryCode: "PT" };
  requestMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/users/me" && init?.method === "PUT") {
      return { ...profile, ...JSON.parse(String(init.body)) };
    }
    if (path === "/users/me") return profile;
    throw new Error(`Rota inesperada: ${path}`);
  });
  const { unmount } = renderEditPage();

  const region = await screen.findByLabelText("Região do registro");
  expect(region.tagName).toBe("INPUT");
  await waitFor(() => expect(region).toHaveValue("LISBOA"));
  await user.clear(region);
  await user.type(region, "Porto");
  await user.click(screen.getByRole("button", { name: "Salvar perfil" }));
  await expectSavedAndBackToProfile();
  const save = requestMock.mock.calls.find(([, init]) => init?.method === "PUT");
  expect(JSON.parse(String(save?.[1]?.body))).toMatchObject({ medicalLicenseState: "Porto" });
  unmount();

  profile = { ...profile, medicalLicenseState: "SP", medicalLicenseCountryCode: "BR" };
  renderEditPage();
  const list = await screen.findByLabelText("Região do registro");
  expect(list.tagName).toBe("SELECT");
  await waitFor(() => expect(list).toHaveValue("SP"));
});

test("o RQE fica ao lado da especialidade, aceita só números e é salvo com o perfil", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/users/me" && init?.method === "PUT") {
      return { ...profile, ...JSON.parse(String(init.body)) };
    }
    if (path === "/users/me") return profile;
    throw new Error(`Rota inesperada: ${path}`);
  });
  renderEditPage();

  const rqe = await screen.findByLabelText("RQE");
  await waitFor(() => expect(rqe).toHaveValue("54321"));
  await user.clear(rqe);
  await user.type(rqe, "RQE 98.765");
  expect(rqe).toHaveValue("98765");

  await user.click(screen.getByRole("button", { name: "Salvar perfil" }));
  await expectSavedAndBackToProfile();
  const save = requestMock.mock.calls.find(([, init]) => init?.method === "PUT");
  expect(JSON.parse(String(save?.[1]?.body))).toMatchObject({ rqe: "98765" });
});

test("RQE sem especialidade não é salvo: pede a especialidade a que ele se refere", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation(async (path: string) => {
    if (path === "/users/me") return profile;
    throw new Error(`Rota inesperada: ${path}`);
  });
  renderEditPage();

  const specialty = await screen.findByLabelText("Especialidade");
  await waitFor(() => expect(screen.getByLabelText("RQE")).toHaveValue("54321"));
  await user.selectOptions(specialty, "");
  await user.click(screen.getByRole("button", { name: "Salvar perfil" }));

  expect(await screen.findByText("Selecione a especialidade a que o RQE se refere.")).toBeVisible();
  expect(requestMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
});

test("o cabeçalho é o mesmo nas três abas e a aba atual acompanha o endereço", async () => {
  window.history.replaceState({}, "", "/app/configuracoes/perfil/convenios");
  render(<Harness><ProfilePlansPage /></Harness>);

  // Mesmo cabeçalho do perfil em Equipe: o nome é o título, com contatos e papel no cartão.
  expect(
    await screen.findByRole("heading", { level: 1, name: "Dra. Marina Lopes" }),
  ).toBeVisible();
  expect(screen.getByText("marina@example.test · +5511999999999")).toBeVisible();
  expect(screen.getByText("Médico")).toBeVisible();
  const trail = within(screen.getByRole("navigation", { name: "Trilha de navegação" }));
  expect(trail.getByRole("link", { name: "Meu perfil" })).toHaveAttribute(
    "href",
    "/app/configuracoes/perfil",
  );
  const tabs = within(screen.getByRole("navigation", { name: "Seções do perfil" }));
  expect(tabs.getByRole("link", { name: "Convênios" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(tabs.getByRole("link", { name: "Visão geral" })).not.toHaveAttribute("aria-current");
  // A ação do cabeçalho acompanha todas as abas.
  expect(screen.getByRole("link", { name: "Editar perfil" })).toBeVisible();
  expect(await screen.findByRole("heading", { name: "Convênios" })).toBeVisible();
  expect(screen.queryByLabelText("Registro profissional")).not.toBeInTheDocument();
});

test("sair da edição com o perfil alterado pede confirmação antes de descartar", async () => {
  const user = userEvent.setup();
  renderEditPage();

  const name = await screen.findByLabelText("Nome");
  await waitFor(() => expect(name).toHaveValue("Dra. Marina Lopes"));
  await user.type(name, " Silva");
  // A trilha e o Cancelar levam de volta a Meu perfil e passam pelo aviso.
  await user.click(screen.getByRole("link", { name: "Meu perfil" }));

  expect(await screen.findByText("Descartar alterações?")).toBeVisible();
  expect(window.location.pathname).toBe("/app/configuracoes/perfil/editar");

  await user.click(screen.getByRole("button", { name: "Continuar editando" }));
  expect(name).toHaveValue("Dra. Marina Lopes Silva");

  await user.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(await screen.findByText("Descartar alterações?")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Descartar alterações" }));
  await waitFor(() => expect(window.location.pathname).toBe("/app/configuracoes/perfil"));
});

test("cancelar a edição sem alterações volta direto para Meu perfil", async () => {
  const user = userEvent.setup();
  renderEditPage();

  await waitFor(() => expect(screen.getByLabelText("Nome")).toHaveValue("Dra. Marina Lopes"));
  await user.click(screen.getByRole("button", { name: "Cancelar" }));

  expect(screen.queryByText("Descartar alterações?")).not.toBeInTheDocument();
  expect(window.location.pathname).toBe("/app/configuracoes/perfil");
});

test("salvar o perfil volta para a visão geral sem pedir confirmação", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/users/me" && init?.method === "PUT") {
      return { ...profile, ...JSON.parse(String(init.body)) };
    }
    if (path === "/users/me") return profile;
    throw new Error(`Rota inesperada: ${path}`);
  });
  renderEditPage();

  const name = await screen.findByLabelText("Nome");
  await waitFor(() => expect(name).toHaveValue("Dra. Marina Lopes"));
  await user.type(name, " Silva");
  await user.click(screen.getByRole("button", { name: "Salvar perfil" }));

  await expectSavedAndBackToProfile();
  expect(screen.queryByText("Descartar alterações?")).not.toBeInTheDocument();
});

test("médico edita a própria disponibilidade na aba Disponibilidade, com salvar separado da conta", async () => {
  const user = userEvent.setup();
  window.history.replaceState({}, "", "/app/configuracoes/perfil/disponibilidade");
  render(<Harness><ProfileAvailabilityPage /></Harness>);

  expect(
    await screen.findByRole("heading", { name: "Disponibilidade de atendimento" }),
  ).toBeVisible();
  expect(screen.getByLabelText("Segunda-feira, período 1, início")).toHaveValue("08:00");

  await user.click(screen.getByRole("checkbox", { name: /Segunda-feira/ }));
  await user.click(screen.getByRole("button", { name: "Salvar disponibilidade" }));

  expect(await screen.findByText("Disponibilidade atualizada.")).toBeVisible();
  const writes = requestMock.mock.calls.filter(([, init]) => init?.method === "PUT");
  expect(writes).toHaveLength(1);
  expect(writes[0][0]).toBe(`/doctors/${doctorId}/schedule`);
  expect(JSON.parse(String(writes[0][1].body))).toEqual({
    defaultAppointmentDurationMinutes: 30,
    intervals: [],
  });
});

test("horário alterado e não salvo segura a troca de aba", async () => {
  const user = userEvent.setup();
  window.history.replaceState({}, "", "/app/configuracoes/perfil/disponibilidade");
  render(<Harness><ProfileAvailabilityPage /></Harness>);

  await user.click(await screen.findByRole("checkbox", { name: /Segunda-feira/ }));
  await user.click(screen.getByRole("link", { name: "Visão geral" }));

  expect(await screen.findByText("Descartar alterações?")).toBeVisible();
  expect(window.location.pathname).toBe("/app/configuracoes/perfil/disponibilidade");
});

test("quem não é médico só tem a visão geral: sem abas, sem disponibilidade e sem convênios", async () => {
  profile = { ...profile, role: "Secretary", medicalLicense: null, specialty: null };
  render(<Harness><ProfileSettingsPage /></Harness>);

  expect(await screen.findByText(/não possui atuação médica/i)).toBeVisible();
  expect(screen.getByRole("region", { name: "Dados nesta clínica" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Editar perfil" })).toBeVisible();
  expect(screen.queryByRole("navigation", { name: "Seções do perfil" })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Disponibilidade de atendimento" }),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(requestMock).toHaveBeenCalledWith("/users/me"));
  expect(
    requestMock.mock.calls.some(([path]) => String(path).includes("/schedule")),
  ).toBe(false);
  expect(
    screen.queryByRole("heading", { name: "Convênios" }),
  ).not.toBeInTheDocument();
  expect(
    requestMock.mock.calls.some(([path]) => String(path).includes("healthcare-plans")),
  ).toBe(false);
});

test("médico administrador escolhe os próprios convênios na aba Convênios", async () => {
  isAdmin = true;
  const user = userEvent.setup();
  render(<Harness><ProfilePlansPage /></Harness>);

  expect(
    await screen.findByRole("heading", { name: "Convênios" }),
  ).toBeVisible();
  expect(await screen.findByRole("radio", { name: /Padrão da clínica/ })).toBeChecked();
  // Sem mudança não há o que salvar.
  expect(screen.getByRole("button", { name: "Salvar convênios" })).toBeDisabled();

  await user.click(screen.getByRole("radio", { name: /Personalizado/ }));
  await user.click(screen.getByRole("checkbox", { name: "Amil" }));
  await user.click(screen.getByRole("button", { name: "Salvar convênios" }));

  expect(await screen.findByText("Convênios atualizados.")).toBeVisible();
  const writes = requestMock.mock.calls.filter(([, init]) => init?.method === "PUT");
  expect(writes).toHaveLength(1);
  expect(writes[0][0]).toBe(ownPlansPath);
  expect(JSON.parse(String(writes[0][1].body))).toEqual({
    mode: "Custom",
    healthcarePlanIds: ["plan-unimed", "plan-amil"],
  });
  expect(screen.getByRole("radio", { name: /Personalizado/ })).toBeChecked();
});

test("médico que não administra a clínica só consulta os próprios convênios", async () => {
  ownPlans = { ...ownPlans, mode: "Custom", healthcarePlanIds: ["plan-amil"] };
  render(<Harness><ProfilePlansPage /></Harness>);

  expect(
    await screen.findByRole("heading", { name: "Convênios" }),
  ).toBeVisible();
  const list = await screen.findByRole("list", { name: "Convênios que você atende" });
  expect(list).toHaveTextContent("Amil");
  expect(list).not.toHaveTextContent("Unimed");
  expect(screen.getByText("Personalizado")).toBeVisible();
  expect(
    screen.getByText(/definidos pela administração da clínica/i),
  ).toBeVisible();
  expect(screen.queryByRole("radio", { name: /Personalizado/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Salvar convênios" })).not.toBeInTheDocument();
});

test("médico sem convênios vê que atende apenas particular", async () => {
  ownPlans = { ...ownPlans, mode: "Custom", healthcarePlanIds: [] };
  render(<Harness><ProfilePlansPage /></Harness>);

  expect(
    await screen.findByText("Você atende apenas consulta particular nesta clínica."),
  ).toBeVisible();
});

