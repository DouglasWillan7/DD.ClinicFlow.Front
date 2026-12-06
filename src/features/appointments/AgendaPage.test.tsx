import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PropsWithChildren } from "react";
import type {
  Appointment,
  AuthResponse,
  Clinic,
  DoctorAvailability,
  DoctorSchedule,
  DoctorScheduleBlock,
  Member,
} from "../../api/types";
import { AgendaPage } from "./AgendaPage";

let requestMock = vi.fn();

const clinicId = "10000000-0000-4000-8000-000000000001";
const userId = "10000000-0000-4000-8000-000000000002";
const doctorId = "20000000-0000-4000-8000-000000000001";
const secondDoctorId = "20000000-0000-4000-8000-000000000002";
const patientId = "30000000-0000-4000-8000-000000000001";
const appointmentId = "40000000-0000-4000-8000-000000000001";

const session: AuthResponse = {
  userId,
  email: "secretaria@example.test",
  phone: "+5511999999999",
  clinicId,
  clinicName: "Clínica Vital",
  userClinicId: "uc-secretary",
  clinicRole: "Secretary",
  isAdmin: false,
  roles: ["Secretary"],
  name: "Secretaria",
  availableClinics: [{
    userClinicId: "uc-secretary",
    clinicId,
    clinicName: "Clínica Vital",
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

const clinic: Clinic = {
  id: clinicId,
  name: "Clínica Vital",
  timeZoneId: "America/Sao_Paulo",
  phone: "+551130000000",
  address: "Rua Clínica, 10",
  plan: "Clinic",
  subscriptionStatus: "Active",
  maxDoctors: null,
  createdAtUtc: "2026-08-01T12:00:00Z",
};
const members: Member[] = [
  {
    userClinicId: "uc-doctor-1",
    userId: doctorId,
    displayName: "Dra. Helena Costa",
    role: "Doctor",
    isAdmin: false,
    specialty: "Cardiologia",
    defaultAppointmentDurationMinutes: 30,
  },
  {
    userClinicId: "uc-doctor-2",
    userId: secondDoctorId,
    displayName: "Dr. Paulo Nunes",
    role: "Doctor",
    isAdmin: false,
    specialty: "Neurologia",
    defaultAppointmentDurationMinutes: 45,
  },
];
const appointment: Appointment = {
  id: appointmentId,
  patientId,
  patientName: "Marina Oliveira",
  doctorUserId: doctorId,
  startUtc: "2026-08-10T12:00:00Z",
  endUtc: "2026-08-10T12:30:00Z",
  type: "InPerson",
  status: "AwaitingPatientAction",
  notes: "Retorno com exames",
  createdAtUtc: "2026-08-06T12:00:00Z",
};
const teleconsultation: Appointment = {
  id: "40000000-0000-4000-8000-000000000002",
  patientId: "30000000-0000-4000-8000-000000000002",
  patientName: "Carlos Souza",
  doctorUserId: doctorId,
  startUtc: "2026-08-10T14:00:00Z",
  endUtc: "2026-08-10T15:00:00Z",
  type: "Teleconsultation",
  status: "Confirmed",
  notes: null,
  createdAtUtc: "2026-08-06T12:00:00Z",
};
const canceled: Appointment = {
  id: "40000000-0000-4000-8000-000000000003",
  patientId: "30000000-0000-4000-8000-000000000003",
  patientName: "Paula Ramos",
  doctorUserId: doctorId,
  startUtc: "2026-08-10T16:00:00Z",
  endUtc: "2026-08-10T16:30:00Z",
  type: "InPerson",
  status: "Cancelled",
  notes: null,
  createdAtUtc: "2026-08-06T12:00:00Z",
};
const otherDoctorAppointment: Appointment = {
  id: "40000000-0000-4000-8000-000000000004",
  patientId: "30000000-0000-4000-8000-000000000004",
  patientName: "Bianca Souza",
  doctorUserId: secondDoctorId,
  startUtc: "2026-08-10T13:00:00Z",
  endUtc: "2026-08-10T13:30:00Z",
  type: "InPerson",
  status: "Confirmed",
  notes: null,
  createdAtUtc: "2026-08-06T12:00:00Z",
};
const historicalAppointment: Appointment = {
  id: "40000000-0000-4000-8000-000000000005",
  patientId: "30000000-0000-4000-8000-000000000005",
  patientName: "Paciente Histórico",
  doctorUserId: doctorId,
  startUtc: "2000-08-09T12:00:00Z",
  endUtc: "2000-08-09T12:30:00Z",
  type: "InPerson",
  status: "Confirmed",
  notes: "Atendimento anterior",
  createdAtUtc: "2000-08-01T12:00:00Z",
};
const completedAppointment: Appointment = {
  id: "40000000-0000-4000-8000-000000000006",
  patientId: "30000000-0000-4000-8000-000000000006",
  patientName: "Renata Nascimento",
  doctorUserId: doctorId,
  startUtc: "2026-08-10T17:00:00Z",
  endUtc: "2026-08-10T17:30:00Z",
  type: "InPerson",
  status: "Completed",
  notes: "Acompanhamento",
  createdAtUtc: "2026-08-06T12:00:00Z",
};
const awaitingPatientAppointment: Appointment = {
  ...appointment,
  id: "40000000-0000-4000-8000-000000000007",
  status: "AwaitingPatientAction" as Appointment["status"],
};
const accessRequiredAppointment: Appointment = {
  ...appointment,
  id: "40000000-0000-4000-8000-000000000008",
  patientName: "Paciente sem acesso",
  startUtc: "2026-08-10T15:00:00Z",
  endUtc: "2026-08-10T15:30:00Z",
  status: "AccessRequired" as Appointment["status"],
};
const inProgressAppointment: Appointment = {
  ...appointment,
  id: "40000000-0000-4000-8000-000000000009",
  patientName: "Paciente em atendimento",
  startUtc: "2026-08-10T16:00:00Z",
  endUtc: "2026-08-10T16:30:00Z",
  status: "InProgress" as Appointment["status"],
  notes: null,
  actualStartUtc: "2026-08-10T16:05:00Z",
  actualEndUtc: null,
};
const availability: DoctorAvailability = {
  doctorUserId: doctorId,
  timeZoneId: "America/Sao_Paulo",
  slotDurationMinutes: 30,
  days: [
    {
      date: "2026-08-10",
      status: "Available",
      slots: [
        {
          startUtc: "2026-08-10T12:30:00Z",
          endUtc: "2026-08-10T13:00:00Z",
          label: "09:30",
        },
        {
          startUtc: "2026-08-10T13:30:00Z",
          endUtc: "2026-08-10T14:00:00Z",
          label: "10:30",
        },
      ],
    },
    {
      date: "2099-08-10",
      status: "Available",
      slots: [
        {
          startUtc: "2099-08-10T12:30:00Z",
          endUtc: "2099-08-10T13:00:00Z",
          label: "09:30",
        },
      ],
    },
    {
      date: "2099-08-11",
      status: "Available",
      slots: [
        {
          startUtc: "2099-08-11T12:30:00Z",
          endUtc: "2099-08-11T13:00:00Z",
          label: "09:30",
        },
      ],
    },
  ],
};

function QueryHarness({ children }: PropsWithChildren) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function findTimeline(doctorName = "Dra. Helena Costa") {
  const heading = await screen.findByRole("heading", { name: doctorName });
  return heading.closest("section")!;
}

function mockAgenda(appointments: Appointment[] = [appointment]) {
  requestMock = vi.fn(async (path: string) => {
    if (path === "/clinics/current") return clinic;
    if (path === `/clinics/${clinicId}/members/summary`) return members;
    if (path.startsWith("/appointments?")) return appointments;
    if (path === `/appointments/${appointmentId}`) return appointment;
    if (path.startsWith(`/doctors/${doctorId}/availability`)) return availability;
    if (path.startsWith(`/doctors/${secondDoctorId}/availability`)) {
      return { ...availability, doctorUserId: secondDoctorId, days: [] };
    }
    throw new Error(`Unexpected request: ${path}`);
  });
}

beforeEach(() => {
  activeSession = session;
  window.history.replaceState({}, "", "/app/agenda?date=2026-08-10");
  mockAgenda();
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("abre o menu e mantém o agendamento completo vinculado ao médico ativo", async () => {
  const user = userEvent.setup();
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  const trigger = await screen.findByRole("button", {
    name: "Nova consulta · Dra. Helena",
  });
  expect(trigger).toHaveAttribute("aria-expanded", "false");

  await user.click(trigger);

  expect(trigger).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("menu", { name: "Nova consulta" })).toBeVisible();
  await user.click(screen.getByRole("menuitem", { name: /Agendar consulta/ }));

  expect(`${window.location.pathname}${window.location.search}`).toBe(
    `/app/agenda/nova?date=2026-08-10&doctorId=${doctorId}`,
  );
});

test("abre a consulta rápida com data e médico ativos", async () => {
  const user = userEvent.setup();
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  await user.click(
    await screen.findByRole("button", { name: "Nova consulta · Dra. Helena" }),
  );
  await user.click(screen.getByRole("menuitem", { name: /Consulta rápida/ }));

  expect(`${window.location.pathname}${window.location.search}`).toBe(
    `/app/agenda/nova?date=2026-08-10&doctorId=${doctorId}&mode=quick`,
  );
});

test("fecha o menu com Escape e devolve o foco ao gatilho", async () => {
  const user = userEvent.setup();
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  const trigger = await screen.findByRole("button", {
    name: "Nova consulta · Dra. Helena",
  });
  await user.click(trigger);
  expect(screen.getByRole("menu", { name: "Nova consulta" })).toBeVisible();

  await user.keyboard("{Escape}");

  expect(screen.queryByRole("menu", { name: "Nova consulta" })).not.toBeInTheDocument();
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(trigger).toHaveFocus();
});

test("desabilita a consulta rápida e explica quando não há médico ativo", async () => {
  requestMock = vi.fn(async (path: string) => {
    if (path === "/clinics/current") return clinic;
    if (path === `/clinics/${clinicId}/members/summary`) return [];
    if (path.startsWith("/appointments?")) return [];
    throw new Error(`Unexpected request: ${path}`);
  });
  const user = userEvent.setup();
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  await user.click(
    await screen.findByRole("button", { name: "Nova consulta" }),
  );

  expect(
    screen.getByRole("menuitem", { name: /Consulta rápida/ }),
  ).toBeDisabled();
  expect(screen.getByText("Selecione um médico para usar este atalho.")).toBeVisible();
  expect(
    screen.getByRole("menuitem", { name: /Agendar consulta/ }),
  ).toBeEnabled();
});

test("apresenta o médico ativo com especialidade, dia e horários livres", async () => {
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  const timeline = await findTimeline();
  expect(
    within(timeline).getByText("Cardiologia · Segunda-feira, 10 de agosto de 2026"),
  ).toBeVisible();
  expect(within(timeline).getByText("2 horários livres")).toBeVisible();
  expect(screen.getByText("Por médico")).toBeVisible();
  expect(requestMock).toHaveBeenCalledWith(
    `/doctors/${doctorId}/availability?from=2026-08-01&to=2026-08-31`,
  );
});

test("monta a linha do tempo com consultas, horários livres e intervalo", async () => {
  mockAgenda([appointment, teleconsultation, canceled]);
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  const timeline = await findTimeline();

  expect(await within(timeline).findByText("Marina Oliveira")).toBeVisible();
  expect(within(timeline).getByText("Retorno com exames · 30 min")).toBeVisible();
  expect(within(timeline).getByText("Carlos Souza")).toBeVisible();
  expect(within(timeline).getByText("Paula Ramos")).toBeVisible();
  expect(
    within(timeline).queryByRole("button", {
      name: "Abrir consulta de Marina Oliveira",
    }),
  ).not.toBeInTheDocument();
  expect(
    within(timeline).getAllByRole("button", { name: /disponível — agendar/ }),
  ).toHaveLength(2);
  expect(within(timeline).getByText("Intervalo · 10:00 – 10:30")).toBeVisible();
});

test("mostra na linha do tempo quem já confirmou a presença pelo lembrete", async () => {
  mockAgenda([
    {
      ...appointment,
      status: "Confirmed",
      attendanceConfirmedAtUtc: "2026-08-25T12:10:00Z",
    },
    teleconsultation,
  ]);
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  const timeline = await findTimeline();
  const answered = (await within(timeline).findByText("Marina Oliveira")).closest("li")!;
  const unanswered = within(timeline).getByText("Carlos Souza").closest("li")!;

  expect(within(answered).getByText("Presença confirmada")).toBeVisible();
  expect(within(unanswered).getByText("Confirmada")).toBeVisible();
  expect(within(unanswered).queryByText("Presença confirmada")).not.toBeInTheDocument();
});

test("mantém estados sem acesso visíveis, mas sem ação para abrir consulta", async () => {
  activeSession = {
    ...session,
    userId: doctorId,
    userClinicId: "uc-doctor-1",
    clinicRole: "Doctor",
    isAdmin: false,
    roles: ["Doctor"],
    name: "Dra. Helena Costa",
  };
  mockAgenda([awaitingPatientAppointment, accessRequiredAppointment]);

  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  const timeline = await findTimeline();
  expect(
    within(timeline).getByText("Aguardando confirmação do paciente"),
  ).toBeVisible();
  expect(within(timeline).getByText("Acesso necessário")).toBeVisible();
  expect(
    within(timeline).queryByRole("button", { name: /Abrir consulta/ }),
  ).not.toBeInTheDocument();
});

test("permite à secretaria concluir a ação única sem expor dados clínicos no diálogo", async () => {
  activeSession = {
    ...session,
    userClinicId: "50000000-0000-4000-8000-000000000001",
    clinicRole: "Secretary",
    isAdmin: false,
  };
  const pendingAppointment = {
    ...awaitingPatientAppointment,
    notes: null,
  };
  const action = {
    actionId: "60000000-0000-4000-8000-000000000001",
    actionType: "AppointmentWithDataSharing",
    status: "Pending",
    requestedAtUtc: "2026-08-06T12:00:00Z",
    expiresAtUtc: "2026-08-10T12:00:00Z",
    completedAtUtc: null,
    completionMethod: null,
    latestChallenge: {
      challengeId: "70000000-0000-4000-8000-000000000001",
      type: "Token",
      channel: "WhatsApp",
      status: "Sent",
      attemptNumber: 1,
      expiresAtUtc: "2026-08-10T12:00:00Z",
      retryAtUtc: null,
    },
  } as const;
  requestMock = vi.fn(async (path: string) => {
    if (path === "/clinics/current") return clinic;
    if (path === `/clinics/${clinicId}/members/summary`) return members;
    if (path.startsWith("/appointments?")) return [pendingAppointment];
    if (path.startsWith(`/doctors/${doctorId}/availability`)) return availability;
    if (path === `/patient-actions/appointments/${pendingAppointment.id}`) {
      return action;
    }
    if (
      path ===
      `/patient-actions/challenges/${action.latestChallenge.challengeId}/complete-token`
    ) {
      return { status: "Completed" };
    }
    throw new Error(`Unexpected request: ${path}`);
  });

  const user = userEvent.setup();
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  await user.click(
    await screen.findByRole("button", {
      name: "Confirmar ação de Marina Oliveira",
    }),
  );

  const dialog = screen.getByRole("dialog", { name: "Confirmação do paciente" });
  expect(within(dialog).queryByText(/exame|diagnóstico|prontuário/i)).not.toBeInTheDocument();
  await user.type(within(dialog).getByLabelText("Código de confirmação"), "12a3456");
  await user.click(within(dialog).getByRole("button", { name: "Confirmar código" }));

  await waitFor(() =>
    expect(requestMock).toHaveBeenCalledWith(
      `/patient-actions/challenges/${action.latestChallenge.challengeId}/complete-token`,
      {
        method: "POST",
        body: JSON.stringify({ token: "123456" }),
      },
    ),
  );
  expect(within(dialog).getByRole("status")).toHaveTextContent(
    "Ação confirmada",
  );
});

test("exibe o início efetivo sem substituir a janela agendada", async () => {
  activeSession = {
    ...session,
    userId: doctorId,
    userClinicId: "uc-doctor-1",
    clinicRole: "Doctor",
    isAdmin: false,
    roles: ["Doctor"],
    name: "Dra. Helena Costa",
  };
  mockAgenda([inProgressAppointment]);

  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  const timeline = await findTimeline();
  expect(within(timeline).getByText("30 min")).toBeVisible();
  expect(
    within(timeline).getByText("Início efetivo · 13:05"),
  ).toBeVisible();
  expect(
    within(timeline).getByRole("button", {
      name: "Abrir consulta de Paciente em atendimento",
    }),
  ).toBeVisible();
});

test("resume o dia sem contar canceladas e conta os horários livres", async () => {
  mockAgenda([appointment, teleconsultation, canceled]);
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  const timeline = await findTimeline();
  await within(timeline).findByText("Marina Oliveira");

  const summary = screen
    .getByRole("heading", { name: "Resumo do dia" })
    .closest("section")!;
  const stats = within(summary).getAllByRole("definition");
  expect(stats.map((stat) => stat.textContent)).toEqual(["2", "1", "1", "2"]);
});

test.each<{ profile: string; roles: AuthResponse["roles"] }>([
  { profile: "médico", roles: ["Doctor"] },
  { profile: "médico administrador", roles: ["Admin", "Doctor"] },
])("adapta Minha Agenda para o $profile", async ({ roles }) => {
  activeSession = {
    ...session,
    userId: doctorId,
    email: "helena@example.test",
    userClinicId: "uc-doctor-1",
    clinicRole: "Doctor",
    isAdmin: roles.includes("Admin"),
    roles: [...roles],
    name: "Dra. Helena Costa",
  };
  const user = userEvent.setup();
  mockAgenda([appointment, teleconsultation, completedAppointment]);
  render(
    <QueryHarness>
      <AgendaPage personal />
    </QueryHarness>,
  );

  expect(await screen.findByText("Minha Agenda")).toBeVisible();
  expect(screen.getByText("Agendas")).toBeVisible();
  expect(screen.queryByText("Por médico")).not.toBeInTheDocument();
  const timelineTitle = await screen.findByRole("heading", {
    name: "Segunda-feira, 10 Ago 2026",
  });
  const personalTimeline = timelineTitle.closest("section")!;
  expect(personalTimeline).toBeVisible();
  expect(
    within(personalTimeline).getByRole("button", {
      name: "Abrir consulta de Carlos Souza",
    }),
  ).toBeVisible();
  expect(
    within(personalTimeline).queryByRole("button", {
      name: "Abrir consulta de Marina Oliveira",
    }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /^Nova consulta$/ }),
  ).toBeVisible();

  const summary = screen
    .getByRole("heading", { name: "Resumo do dia" })
    .closest("section")!;
  expect(
    within(summary).getAllByRole("definition").map((stat) => stat.textContent),
  ).toEqual(["3", "1", "1", "1"]);
  expect(within(summary).getByText("Realizadas")).toBeVisible();
  expect(within(summary).queryByText("Horários livres")).not.toBeInTheDocument();

  const nextAppointment = screen
    .getByRole("heading", { name: "Próxima consulta" })
    .closest("section")!;
  expect(within(nextAppointment).getByText("Carlos Souza")).toBeVisible();
  expect(within(nextAppointment).getByText("11:00 · 60 min")).toBeVisible();
  await user.click(
    within(nextAppointment).getByRole("button", { name: "Abrir prontuário" }),
  );
  expect(window.location.pathname).toBe(
    `/app/pacientes/${teleconsultation.patientId}`,
  );
});

test("Minha Agenda ignora outro médico informado na URL", async () => {
  activeSession = {
    ...session,
    userId: doctorId,
    userClinicId: "uc-doctor-1",
    clinicRole: "Doctor",
    isAdmin: true,
    roles: ["Admin", "Doctor"],
    name: "Dra. Helena Costa",
  };
  window.history.replaceState(
    {},
    "",
    `/app/inicio?date=2026-08-10&doctorId=${secondDoctorId}`,
  );
  mockAgenda([appointment, otherDoctorAppointment]);

  render(
    <QueryHarness>
      <AgendaPage personal />
    </QueryHarness>,
  );

  const timeline = await screen.findByRole("region", {
    name: "Segunda-feira, 10 Ago 2026",
  });
  expect(within(timeline).getByText("Marina Oliveira")).toBeVisible();
  expect(screen.queryByText("Bianca Souza")).not.toBeInTheDocument();
  expect(
    requestMock.mock.calls.some(([path]) =>
      String(path).includes(`/doctors/${secondDoctorId}/availability`),
    ),
  ).toBe(false);
});

test("filtro de tipo marca o horário como ocupado sem mexer no resumo", async () => {
  const user = userEvent.setup();
  mockAgenda([appointment, teleconsultation]);
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  const timeline = await findTimeline();
  expect(await within(timeline).findByText("Marina Oliveira")).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Teleconsulta" }));

  expect(within(timeline).queryByText("Marina Oliveira")).not.toBeInTheDocument();
  expect(
    within(timeline).getByText("Ocupado · presencial (fora do filtro)"),
  ).toBeVisible();
  expect(within(timeline).getByText("Carlos Souza")).toBeVisible();
  expect(within(timeline).getByText("2 horários livres")).toBeVisible();
  const summary = screen
    .getByRole("heading", { name: "Resumo do dia" })
    .closest("section")!;
  expect(
    within(summary).getAllByRole("definition").map((stat) => stat.textContent),
  ).toEqual(["2", "1", "1", "2"]);
});

test("leva o slot livre para o agendamento com médico e horário resolvidos", async () => {
  const user = userEvent.setup();
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  await user.click(
    await screen.findByRole("button", { name: "09:30, disponível — agendar" }),
  );

  expect(`${window.location.pathname}${window.location.search}`).toBe(
    `/app/agenda/nova?date=2026-08-10&doctorId=${doctorId}&time=09%3A30`,
  );
});

// A escolha do médico é da busca global da topbar; a página só lê ?doctorId=.
test("abre a agenda do médico pedido na URL, sem misturar com o outro", async () => {
  window.history.replaceState(
    {},
    "",
    `/app/agenda?date=2026-08-10&doctorId=${secondDoctorId}`,
  );
  mockAgenda([appointment, otherDoctorAppointment]);
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  const timeline = await findTimeline("Dr. Paulo Nunes");
  expect(await within(timeline).findByText("Bianca Souza")).toBeVisible();
  expect(screen.queryByText("Marina Oliveira")).not.toBeInTheDocument();
  expect(requestMock).toHaveBeenCalledWith(
    `/doctors/${secondDoctorId}/availability?from=2026-08-01&to=2026-08-31`,
  );
});

test("médico que pede a agenda de um colega na URL continua na própria", async () => {
  activeSession = {
    ...session,
    userId: doctorId,
    userClinicId: "uc-doctor-1",
    clinicRole: "Doctor",
    isAdmin: true,
    roles: ["Admin", "Doctor"],
    name: "Dra. Helena Costa",
  };
  window.history.replaceState(
    {},
    "",
    `/app/agenda?date=2026-08-10&doctorId=${secondDoctorId}`,
  );
  mockAgenda([appointment, otherDoctorAppointment]);
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  const timeline = await findTimeline("Dra. Helena Costa");
  expect(await within(timeline).findByText("Marina Oliveira")).toBeVisible();
  expect(screen.queryByText("Bianca Souza")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Dr. Paulo Nunes" }),
  ).not.toBeInTheDocument();
  expect(requestMock).not.toHaveBeenCalledWith(
    expect.stringContaining(`/doctors/${secondDoctorId}/`),
  );
});

test("mantém datas indisponíveis sem consultar disponibilidade quando não há médico", async () => {
  window.history.replaceState({}, "", "/app/agenda?date=2000-08-10");
  requestMock = vi.fn(async (path: string) => {
    if (path === "/clinics/current") return clinic;
    if (path === `/clinics/${clinicId}/members/summary`) return [];
    if (path.startsWith("/appointments?")) return [];
    throw new Error(`Unexpected request: ${path}`);
  });
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  expect(
    await screen.findByRole("button", {
      // O dia aberto segue destacado mesmo sem poder ser escolhido de novo.
      name: "10 de agosto de 2000, data passada, sem consultas, selecionado",
    }),
  ).toBeDisabled();
  expect(
    requestMock.mock.calls.some(([path]) =>
      String(path).includes("/availability"),
    ),
  ).toBe(false);
});

test("troca o dia pelo calendário e mantém a data na URL", async () => {
  window.history.replaceState({}, "", "/app/agenda?date=2099-08-10");
  const user = userEvent.setup();
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  await user.click(
    await screen.findByRole("button", {
      name: "11 de agosto de 2099, disponível, sem consultas",
    }),
  );

  expect(`${window.location.pathname}${window.location.search}`).toBe(
    "/app/agenda?date=2099-08-11",
  );
  expect(
    await screen.findByText(/Terça-feira, 11 de agosto de 2099/),
  ).toBeVisible();
});

test("habilita somente dias passados com consultas do médico", async () => {
  window.history.replaceState({}, "", "/app/agenda?date=2000-08-10");
  mockAgenda([historicalAppointment]);
  const user = userEvent.setup();
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  expect(
    await screen.findByRole("button", {
      name: "8 de agosto de 2000, data passada, sem consultas",
    }),
  ).toBeDisabled();

  const pastDay = await screen.findByRole("button", {
    name: "9 de agosto de 2000, data passada, 1 consulta",
  });
  expect(pastDay).toBeEnabled();
  await user.click(pastDay);

  expect(`${window.location.pathname}${window.location.search}`).toBe(
    "/app/agenda?date=2000-08-09",
  );
  expect(
    await within(await findTimeline()).findByText("Paciente Histórico"),
  ).toBeVisible();
});

test("busca a disponibilidade novamente ao navegar para outro mês", async () => {
  const user = userEvent.setup();
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  await screen.findByRole("table", { name: "Calendário de agosto de 2026" });
  await user.click(screen.getByRole("button", { name: "Próximo mês" }));

  await waitFor(() =>
    expect(requestMock).toHaveBeenCalledWith(
      `/doctors/${doctorId}/availability?from=2026-09-01&to=2026-09-30`,
    ),
  );
  expect(
    await screen.findByText(/Segunda-feira, 10 de agosto de 2026/),
  ).toBeVisible();
});

test("mostra erro recuperável quando a disponibilidade mensal falha", async () => {
  let availabilityAttempts = 0;
  requestMock = vi.fn(async (path: string) => {
    if (path === "/clinics/current") return clinic;
    if (path === `/clinics/${clinicId}/members/summary`) return members;
    if (path.startsWith("/appointments?")) return [appointment];
    if (path.startsWith(`/doctors/${doctorId}/availability`)) {
      availabilityAttempts += 1;
      if (availabilityAttempts === 1) throw new Error("offline");
      return availability;
    }
    throw new Error(`Unexpected request: ${path}`);
  });
  const user = userEvent.setup();
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Não foi possível carregar a disponibilidade do médico.",
  );
  await user.click(screen.getByRole("button", { name: "Tentar novamente" }));

  expect(
    await screen.findByRole("table", { name: "Calendário de agosto de 2026" }),
  ).toBeVisible();
  expect(availabilityAttempts).toBe(2);
});

test("anuncia o desafio criado e remove somente o marcador com replace", async () => {
  window.history.replaceState(
    {},
    "",
    `/app/agenda?date=2026-08-10&appointmentId=${appointmentId}&created=true`,
  );
  let dismissSuccess: (() => void) | null = null;
  const nativeSetTimeout = window.setTimeout.bind(window);
  vi.spyOn(window, "setTimeout").mockImplementation(
    (handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      if (timeout === 4_000) {
        dismissSuccess = () => {
          if (typeof handler === "function") handler(...args);
        };
        return 4_000;
      }
      return nativeSetTimeout(handler, timeout, ...args);
    },
  );
  const replaceSpy = vi.spyOn(window.history, "replaceState");

  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  expect(
    await screen.findByRole("status", { name: "Agendamento aguardando paciente" }),
  ).toHaveTextContent(
    "Aguardando a confirmação do paciente e o compartilhamento dos dados com o médico",
  );
  expect(dismissSuccess).not.toBeNull();

  act(() => dismissSuccess?.());

  await waitFor(() =>
    expect(`${window.location.pathname}${window.location.search}`).toBe(
      `/app/agenda?date=2026-08-10&appointmentId=${appointmentId}`,
    ),
  );
  expect(replaceSpy).toHaveBeenCalled();
  expect(
    screen.queryByRole("status", { name: "Agendamento aguardando paciente" }),
  ).not.toBeInTheDocument();
});

test("explica que o novo agendamento aguarda confirmação e compartilhamento", async () => {
  window.history.replaceState(
    {},
    "",
    `/app/agenda?date=2026-08-10&appointmentId=${awaitingPatientAppointment.id}&created=true`,
  );
  requestMock = vi.fn(async (path: string) => {
    if (path === "/clinics/current") return clinic;
    if (path === `/clinics/${clinicId}/members/summary`) return members;
    if (path.startsWith("/appointments?")) return [awaitingPatientAppointment];
    if (path === `/appointments/${awaitingPatientAppointment.id}`) {
      return awaitingPatientAppointment;
    }
    if (path.startsWith(`/doctors/${doctorId}/availability`)) return availability;
    throw new Error(`Unexpected request: ${path}`);
  });

  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  expect(
    await screen.findByRole("status", {
      name: "Agendamento aguardando paciente",
    }),
  ).toHaveTextContent(
    "Aguardando a confirmação do paciente e o compartilhamento dos dados com o médico",
  );
});

test.each(["nao-e-guid", "%2Fadmin%2Fsegredo"])(
  "ignora appointmentId inválido sem buscar detalhe: %s",
  async (invalidId) => {
    window.history.replaceState(
      {},
      "",
      `/app/agenda?date=2026-08-10&appointmentId=${invalidId}&created=true`,
    );
    render(
      <QueryHarness>
        <AgendaPage />
      </QueryHarness>,
    );

    expect(
      await screen.findByRole("heading", { name: "Dra. Helena Costa" }),
    ).toBeVisible();
    expect(
      await screen.findByRole("status", { name: "Consulta agendada" }),
    ).toHaveTextContent("Consulta agendada com sucesso.");
    expect(
      requestMock.mock.calls.some(([path]) =>
        /^\/appointments\/[^?]/.test(String(path)),
      ),
    ).toBe(false);
  },
);

test("recupera falha da agenda com nova tentativa", async () => {
  let attempts = 0;
  requestMock = vi.fn(async (path: string) => {
    if (path === "/clinics/current") return clinic;
    if (path === `/clinics/${clinicId}/members/summary`) return members;
    if (path.startsWith("/appointments?")) {
      attempts += 1;
      if (attempts === 1) throw new Error("offline");
      return [appointment];
    }
    if (path.startsWith(`/doctors/${doctorId}/availability`)) return availability;
    throw new Error(`Unexpected request: ${path}`);
  });
  const user = userEvent.setup();
  render(
    <QueryHarness>
      <AgendaPage />
    </QueryHarness>,
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Não foi possível carregar as consultas deste dia.",
  );

  await user.click(screen.getByRole("button", { name: "Tentar novamente" }));

  const timeline = await findTimeline();
  expect(await within(timeline).findByText("Marina Oliveira")).toBeVisible();
  expect(attempts).toBe(2);
});

describe("ausências na agenda", () => {
  const doctorSession: AuthResponse = {
    ...session,
    userId: doctorId,
    userClinicId: "uc-doctor-1",
    clinicRole: "Doctor",
    roles: ["Doctor"],
    name: "Dra. Helena Costa",
  };
  const day = "2099-08-10";

  /** API com estado: o bloqueio criado passa a valer na disponibilidade seguinte. */
  function mockAgendaWithBlocks({
    blocks: seed = [],
    appointments: dayAppointments = [],
  }: { blocks?: DoctorScheduleBlock[]; appointments?: Appointment[] } = {}) {
    const blocks: DoctorScheduleBlock[] = [...seed];
    const posted: unknown[] = [];
    const deleted: string[] = [];
    const postedRanges: unknown[] = [];
    const releasedRanges: string[] = [];
    const nextDate = (value: string) =>
      new Date(Date.parse(`${value}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    requestMock = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/clinics/current") return clinic;
      if (path === `/clinics/${clinicId}/members/summary`) return members;
      if (path.startsWith("/appointments?")) return dayAppointments;
      if (path === `/doctors/${doctorId}/schedule`) {
        return {
          doctorUserId: doctorId,
          slotDurationMinutes: 60,
          intervals: [
            { id: "manha", dayOfWeek: "Monday", startLocal: "08:00:00", endLocal: "12:00:00" },
            { id: "tarde", dayOfWeek: "Monday", startLocal: "14:00:00", endLocal: "18:00:00" },
          ],
          blocks: [...blocks],
        } satisfies DoctorSchedule;
      }
      if (path === `/doctors/${doctorId}/schedule/blocks` && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as {
          date: string;
          reason: string | null;
          startLocal?: string;
          endLocal?: string;
        };
        posted.push(body);
        const created: DoctorScheduleBlock = {
          id: `block-${blocks.length + 1}`,
          date: body.date,
          startLocal: body.startLocal ? `${body.startLocal}:00` : null,
          endLocal: body.endLocal ? `${body.endLocal}:00` : null,
          reason: body.reason,
        };
        blocks.push(created);
        return created;
      }
      if (path === `/doctors/${doctorId}/schedule/blocks/range` && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as {
          fromDate: string;
          untilDate: string;
          reason: string | null;
        };
        postedRanges.push(body);
        const created: DoctorScheduleBlock[] = [];
        const skippedDates: string[] = [];
        // Como a API: um dia inteiro por data, pulando as que já têm bloqueio.
        for (let date = body.fromDate; date <= body.untilDate; date = nextDate(date)) {
          if (blocks.some((block) => block.date === date)) {
            skippedDates.push(date);
            continue;
          }
          const block: DoctorScheduleBlock = {
            id: `block-${blocks.length + 1}`,
            date,
            startLocal: null,
            endLocal: null,
            reason: body.reason,
          };
          blocks.push(block);
          created.push(block);
        }
        return { blocks: created, skippedDates };
      }
      const rangeRemoval =
        /^\/doctors\/[^/]+\/schedule\/blocks\/range\?from=([\d-]+)&to=([\d-]+)$/.exec(path);
      if (rangeRemoval && init?.method === "DELETE") {
        const [, from, to] = rangeRemoval;
        releasedRanges.push(`${from}..${to}`);
        for (let index = blocks.length - 1; index >= 0; index -= 1) {
          const block = blocks[index];
          if (!block.startLocal && block.date >= from && block.date <= to) blocks.splice(index, 1);
        }
        return undefined;
      }
      const removal = /^\/doctors\/[^/]+\/schedule\/blocks\/(.+)$/.exec(path);
      if (removal && init?.method === "DELETE") {
        deleted.push(removal[1]);
        blocks.splice(blocks.findIndex((block) => block.id === removal[1]), 1);
        return undefined;
      }
      if (path.startsWith(`/doctors/${doctorId}/availability`)) {
        const dayBlocks = blocks.filter((block) => block.date === day);
        const fullDay = dayBlocks.some((block) => !block.startLocal);
        const periods = dayBlocks
          .filter((block) => block.startLocal)
          .map((block) => ({ startLocal: block.startLocal!, endLocal: block.endLocal! }));
        const hours = ["08", "09", "10", "11", "14", "15", "16", "17"].filter(
          (hour) =>
            !periods.some(
              (period) => period.startLocal <= `${hour}:00:00` && `${hour}:00:00` < period.endLocal,
            ) &&
            !dayAppointments.some(
              (appointment) => appointment.startUtc.slice(11, 13) === String(Number(hour) + 3).padStart(2, "0"),
            ),
        );
        return {
          doctorUserId: doctorId,
          timeZoneId: "America/Sao_Paulo",
          slotDurationMinutes: 60,
          days: [
            {
              date: day,
              status: fullDay ? "Blocked" : "Available",
              slots: fullDay
                ? []
                : hours.map((hour) => ({
                    startUtc: `${day}T${String(Number(hour) + 3).padStart(2, "0")}:00:00Z`,
                    endUtc: `${day}T${String(Number(hour) + 4).padStart(2, "0")}:00:00Z`,
                    label: `${hour}:00`,
                  })),
              blockedPeriods: periods,
            },
          ],
        } satisfies DoctorAvailability;
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    return { posted, deleted, postedRanges, releasedRanges };
  }

  function appointmentAt(id: string, startUtc: string, patientName: string, status: Appointment["status"] = "Confirmed"): Appointment {
    return {
      ...appointment,
      id,
      patientName,
      startUtc,
      endUtc: startUtc.replace(/:00:00Z$/, ":30:00Z"),
      status,
    };
  }

  function renderAgenda() {
    render(
      <QueryHarness>
        <AgendaPage />
      </QueryHarness>,
    );
  }

  /** Abre o "Bloquear" do cabeçalho e espera a grade do médico chegar ao formulário. */
  async function openBlockPopover(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: "Bloquear" }));
    const dialog = screen.getByRole("dialog", { name: "Bloquear 10/08/2099" });
    await within(dialog).findByRole("radio", { name: /Tarde/ });
    return dialog;
  }

  function dayCell(name: RegExp) {
    return screen.getByRole("button", { name }).closest("td")!;
  }

  beforeEach(() => {
    activeSession = doctorSession;
    window.history.replaceState({}, "", `/app/agenda?date=${day}`);
  });

  test("bloquear o dia pelo cabeçalho atualiza calendário e horários sem recarregar", async () => {
    const { posted } = mockAgendaWithBlocks();
    const user = userEvent.setup();
    renderAgenda();

    expect(
      await screen.findByRole("button", { name: /^10 de agosto de 2099, disponível/ }),
    ).toBeVisible();
    const dialog = await openBlockPopover(user);
    expect(within(dialog).getByRole("button", { name: "Escolha o que bloquear" })).toBeDisabled();
    await user.click(within(dialog).getByRole("radio", { name: /Dia inteiro/ }));
    await user.type(within(dialog).getByLabelText("Motivo (opcional)"), "Congresso");
    await user.click(within(dialog).getByRole("button", { name: "Bloquear dia" }));

    expect(posted).toEqual([{ date: day, reason: "Congresso" }]);
    expect(
      await screen.findByRole("button", {
        name: "10 de agosto de 2099, bloqueado, sem consultas, selecionado",
      }),
    ).toBeEnabled();
    const timeline = await findTimeline();
    expect(within(timeline).getByText("Dia inteiro bloqueado na agenda do médico.")).toBeVisible();
    expect(within(timeline).getByText("· Congresso")).toBeVisible();
    expect(within(timeline).getByRole("button", { name: "Liberar o dia inteiro" })).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Dia bloqueado inteiro se libera pela faixa: o "Bloquear" sai do cabeçalho.
    expect(screen.queryByRole("button", { name: "Bloquear" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "08:00, disponível — agendar" })).not.toBeInTheDocument();
  });

  test("bloquear só a tarde tira os horários dela, mostra a faixa e marca o calendário", async () => {
    const { posted } = mockAgendaWithBlocks();
    const user = userEvent.setup();
    renderAgenda();

    const dialog = await openBlockPopover(user);
    await user.click(within(dialog).getByRole("radio", { name: /Tarde/ }));
    await user.click(within(dialog).getByRole("button", { name: "Bloquear tarde" }));

    expect(posted).toEqual([{ date: day, reason: null, startLocal: "14:00", endLocal: "18:00" }]);
    const timeline = await findTimeline();
    expect(await within(timeline).findByText("Bloqueado · 14:00 – 18:00")).toBeVisible();
    expect(within(timeline).getByRole("button", { name: "Liberar das 14:00 às 18:00" })).toBeVisible();
    expect(within(timeline).getByRole("button", { name: "08:00, disponível — agendar" })).toBeVisible();
    expect(
      within(timeline).queryByRole("button", { name: "14:00, disponível — agendar" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "10 de agosto de 2099, disponível, bloqueio parcial, sem consultas, selecionado",
      }),
    ).toBeEnabled();
    expect(
      await screen.findByRole("button", { name: "Abrir 10/08, 14:00–18:00" }),
    ).toBeVisible();

    // De volta ao popover: a tarde e o dia inteiro ficam indisponíveis e nada vem marcado.
    const again = await openBlockPopover(user);
    expect(within(again).getByRole("radio", { name: /Tarde/ })).toBeDisabled();
    expect(within(again).getByRole("radio", { name: /Dia inteiro/ })).toBeDisabled();
    expect(within(again).getByRole("radio", { name: /Manhã/ })).not.toBeChecked();
    expect(within(again).getByRole("button", { name: "Escolha o que bloquear" })).toBeDisabled();
  });

  test("Liberar na faixa remove o bloqueio e devolve os horários", async () => {
    const { deleted } = mockAgendaWithBlocks({
      blocks: [{ id: "seed-1", date: day, startLocal: "14:00:00", endLocal: "18:00:00", reason: "Reunião clínica" }],
    });
    const user = userEvent.setup();
    renderAgenda();

    const timeline = await findTimeline();
    expect(await within(timeline).findByText("· Reunião clínica")).toBeVisible();
    await user.click(within(timeline).getByRole("button", { name: "Liberar das 14:00 às 18:00" }));

    await waitFor(() => expect(deleted).toEqual(["seed-1"]));
    expect(
      await within(timeline).findByRole("button", { name: "14:00, disponível — agendar" }),
    ).toBeVisible();
    expect(within(timeline).queryByText(/^Bloqueado/)).not.toBeInTheDocument();
  });

  test("outro horário pede início e fim válidos antes de enviar", async () => {
    const { posted } = mockAgendaWithBlocks();
    const user = userEvent.setup();
    renderAgenda();

    const dialog = await openBlockPopover(user);
    await user.click(within(dialog).getByRole("radio", { name: /Outro horário/ }));
    await user.click(within(dialog).getByRole("button", { name: "Bloquear horário" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Informe o início e o fim do período.");
    expect(posted).toEqual([]);

    fireEvent.change(within(dialog).getByLabelText("Das"), { target: { value: "16:30" } });
    fireEvent.change(within(dialog).getByLabelText("Às"), { target: { value: "15:00" } });
    await user.click(within(dialog).getByRole("button", { name: "Bloquear horário" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "O fim do período deve ser depois do início.",
    );

    fireEvent.change(within(dialog).getByLabelText("Às"), { target: { value: "17:00" } });
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Bloquear horário" }));

    await waitFor(() =>
      expect(posted).toEqual([{ date: day, reason: null, startLocal: "16:30", endLocal: "17:00" }]),
    );
    expect(await within(await findTimeline()).findByText("Bloqueado · 16:30 – 17:00")).toBeVisible();
  });

  test("avisa quantas consultas ficam dentro do que vai ser bloqueado", async () => {
    // 09:00 e 14:00 no horário da clínica; a cancelada não conta.
    mockAgendaWithBlocks({
      appointments: [
        appointmentAt("40000000-0000-4000-8000-000000000101", `${day}T12:00:00Z`, "Marina Oliveira"),
        appointmentAt("40000000-0000-4000-8000-000000000102", `${day}T17:00:00Z`, "Carlos Souza", "AwaitingPatientAction"),
        appointmentAt("40000000-0000-4000-8000-000000000103", `${day}T18:00:00Z`, "Paula Ramos", "Cancelled"),
      ],
    });
    const user = userEvent.setup();
    renderAgenda();

    const dialog = await openBlockPopover(user);
    expect(within(dialog).queryByText(/continua.? na agenda/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: /Dia inteiro/ }));
    expect(
      within(dialog).getByText(
        "2 consultas marcadas neste dia continuam na agenda. Remarque ou cancele com os pacientes.",
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole("radio", { name: /Tarde/ }));
    expect(
      within(dialog).getByText(
        "1 consulta marcada neste período continua na agenda. Remarque ou cancele com o paciente.",
      ),
    ).toBeVisible();
  });

  test("dia inteiro bloqueado com consultas mostra a faixa e não inventa intervalo", async () => {
    mockAgendaWithBlocks({
      appointments: [
        appointmentAt("40000000-0000-4000-8000-000000000101", `${day}T12:00:00Z`, "Marina Oliveira"),
        appointmentAt("40000000-0000-4000-8000-000000000102", `${day}T17:00:00Z`, "Carlos Souza"),
      ],
    });
    const user = userEvent.setup();
    renderAgenda();

    const dialog = await openBlockPopover(user);
    await user.click(within(dialog).getByRole("radio", { name: /Dia inteiro/ }));
    await user.click(within(dialog).getByRole("button", { name: "Bloquear dia" }));

    const timeline = await findTimeline();
    expect(
      await within(timeline).findByText("Dia inteiro bloqueado na agenda do médico."),
    ).toBeVisible();
    expect(within(timeline).getByText("Marina Oliveira")).toBeVisible();
    expect(within(timeline).getByText("Carlos Souza")).toBeVisible();
    expect(within(timeline).queryByText(/^Intervalo/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "10 de agosto de 2099, bloqueado, 2 consultas, selecionado",
      }),
    ).toBeEnabled();
  });

  test("chips de próximas ausências agrupam dias seguidos e abrem o dia", async () => {
    mockAgendaWithBlocks({
      blocks: [
        { id: "ferias-1", date: "2099-08-20", startLocal: null, endLocal: null, reason: "Férias" },
        { id: "ferias-2", date: "2099-08-21", startLocal: null, endLocal: null, reason: "Férias" },
        { id: "tarde", date: day, startLocal: "14:00:00", endLocal: "18:00:00", reason: null },
      ],
    });
    window.history.replaceState({}, "", "/app/agenda?date=2099-08-11");
    const user = userEvent.setup();
    renderAgenda();

    const calendar = (await screen.findByRole("table", { name: /Calendário de agosto de 2099/ })).closest("section")!;
    const chips = await within(calendar).findAllByRole("button", { name: /^Abrir / });
    expect(chips.map((chip) => chip.textContent)).toEqual([
      "10/08 · 14:00–18:00",
      "20/08–21/08 · Dia inteiro",
    ]);

    await user.click(within(calendar).getByRole("button", { name: "Abrir De 20/08 a 21/08, dia inteiro, Férias" }));
    expect(window.location.search).toBe("?date=2099-08-20");
  });

  test("botão direito num dia bloqueia a tarde sem abrir o dia", async () => {
    const { posted } = mockAgendaWithBlocks();
    window.history.replaceState({}, "", "/app/agenda?date=2099-08-11");
    const user = userEvent.setup();
    renderAgenda();

    await screen.findByRole("button", { name: /^10 de agosto de 2099, disponível/ });
    // O menu depende da grade do médico: tenta até ela carregar.
    const menu = await waitFor(() => {
      fireEvent.contextMenu(dayCell(/^10 de agosto de 2099/), { clientX: 120, clientY: 240 });
      return screen.getByRole("menu", { name: "10 de agosto de 2099" });
    });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Bloquear dia inteiroTodos os horários",
      "Bloquear manhã08:00–12:00",
      "Bloquear tarde14:00–18:00",
      "Bloquear vários dias…Escolha a data final",
    ]);
    expect(within(menu).getByRole("menuitem", { name: /Bloquear dia inteiro/ })).toHaveFocus();

    await user.click(within(menu).getByRole("menuitem", { name: /Bloquear tarde/ }));

    await waitFor(() =>
      expect(posted).toEqual([{ date: day, reason: null, startLocal: "14:00", endLocal: "18:00" }]),
    );
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    // O dia aberto continua o mesmo: o menu não troca a data da agenda.
    expect(window.location.search).toBe("?date=2099-08-11");
  });

  test("botão direito num dia bloqueado libera o bloqueio", async () => {
    const { deleted } = mockAgendaWithBlocks({
      blocks: [{ id: "ferias", date: day, startLocal: null, endLocal: null, reason: "Férias" }],
    });
    const user = userEvent.setup();
    renderAgenda();

    await screen.findByRole("button", { name: /^10 de agosto de 2099, bloqueado/ });
    const menu = await waitFor(() => {
      fireEvent.contextMenu(dayCell(/^10 de agosto de 2099/), { clientX: 120, clientY: 240 });
      return screen.getByRole("menu", { name: "10 de agosto de 2099" });
    });
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(1);
    await user.click(within(menu).getByRole("menuitem", { name: /Remover bloqueio do dia\s*Férias/ }));

    await waitFor(() => expect(deleted).toEqual(["ferias"]));
    expect(
      await screen.findByRole("button", { name: /^10 de agosto de 2099, disponível/ }),
    ).toBeEnabled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  test("Esc fecha o menu sem bloquear nada", async () => {
    const { posted } = mockAgendaWithBlocks();
    const user = userEvent.setup();
    renderAgenda();

    await screen.findByRole("button", { name: /^10 de agosto de 2099, disponível/ });
    await waitFor(() => {
      fireEvent.contextMenu(dayCell(/^10 de agosto de 2099/), { clientX: 120, clientY: 240 });
      return screen.getByRole("menu");
    });
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: /Bloquear manhã/ })).toHaveFocus();
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(posted).toEqual([]);
  });

  test("Até bloqueia vários dias de uma vez, mantém o que já estava bloqueado e atualiza os chips", async () => {
    const { posted, postedRanges } = mockAgendaWithBlocks({
      blocks: [{ id: "folga", date: "2099-08-12", startLocal: null, endLocal: null, reason: "Folga" }],
    });
    const user = userEvent.setup();
    renderAgenda();

    const dialog = await openBlockPopover(user);
    fireEvent.change(within(dialog).getByLabelText("Até (opcional)"), {
      target: { value: "2099-08-14" },
    });

    // Vários dias são sempre dias inteiros: os turnos ficam à vista, mas travados.
    expect(within(dialog).getByRole("radio", { name: /Dia inteiro/ })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: /Tarde/ })).toBeDisabled();
    expect(within(dialog).getByRole("radio", { name: /Outro horário/ })).toBeDisabled();
    expect(
      within(dialog).getByText(
        "De 10/08/2099 a 14/08/2099, com os dias inteiros. 1 dia já tem bloqueio e fica como está.",
      ),
    ).toBeVisible();
    await user.type(within(dialog).getByLabelText("Motivo (opcional)"), "Férias");
    await user.click(within(dialog).getByRole("button", { name: "Bloquear 4 dias" }));

    await waitFor(() =>
      expect(postedRanges).toEqual([{ fromDate: day, untilDate: "2099-08-14", reason: "Férias" }]),
    );
    expect(posted).toEqual([]);
    expect(
      await screen.findByRole("button", { name: /^10 de agosto de 2099, bloqueado/ }),
    ).toBeEnabled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const calendar = screen.getByRole("table", { name: /Calendário de agosto de 2099/ }).closest("section")!;
    await waitFor(() =>
      expect(
        within(calendar).getAllByRole("button", { name: /^Abrir / }).map((chip) => chip.textContent),
      ).toEqual(["10/08–11/08 · Dia inteiro", "12/08 · Dia inteiro", "13/08–14/08 · Dia inteiro"]),
    );
  });

  test("data final que não vem depois do dia mostra o erro e não envia", async () => {
    const { postedRanges } = mockAgendaWithBlocks();
    const user = userEvent.setup();
    renderAgenda();

    const dialog = await openBlockPopover(user);
    await user.click(within(dialog).getByRole("radio", { name: /Dia inteiro/ }));
    fireEvent.change(within(dialog).getByLabelText("Até (opcional)"), {
      target: { value: "2099-08-09" },
    });

    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "A data final deve ser depois de 10/08/2099.",
    );
    expect(within(dialog).getByRole("button", { name: "Bloquear período" })).toBeDisabled();

    // Apagar a data final volta ao bloqueio de um dia, com a escolha que já estava feita.
    fireEvent.change(within(dialog).getByLabelText("Até (opcional)"), { target: { value: "" } });
    expect(within(dialog).getByRole("button", { name: "Bloquear dia" })).toBeEnabled();
    expect(postedRanges).toEqual([]);
  });

  test("com data final, o aviso conta as consultas do período inteiro", async () => {
    mockAgendaWithBlocks({
      appointments: [
        appointmentAt("40000000-0000-4000-8000-000000000101", `${day}T12:00:00Z`, "Marina Oliveira"),
        appointmentAt("40000000-0000-4000-8000-000000000102", "2099-08-12T17:00:00Z", "Carlos Souza"),
        appointmentAt("40000000-0000-4000-8000-000000000103", "2099-08-13T18:00:00Z", "Paula Ramos", "Cancelled"),
        // Depois do período: fica de fora.
        appointmentAt("40000000-0000-4000-8000-000000000104", "2099-08-20T12:00:00Z", "Rui Lima"),
      ],
    });
    const user = userEvent.setup();
    renderAgenda();

    const dialog = await openBlockPopover(user);
    fireEvent.change(within(dialog).getByLabelText("Até (opcional)"), {
      target: { value: "2099-08-14" },
    });

    expect(
      await within(dialog).findByText(
        "2 consultas marcadas neste período continuam na agenda. Remarque ou cancele com os pacientes.",
      ),
    ).toBeVisible();
    // A agenda só tem o mês aberto: o período é perguntado à API, já filtrado pelo médico.
    expect(requestMock).toHaveBeenCalledWith(
      `/appointments?from=${encodeURIComponent("2099-08-10T03:00:00.000Z")}&to=${encodeURIComponent("2099-08-15T03:00:00.000Z")}&doctorId=${doctorId}`,
    );
  });

  test("a faixa do dia que faz parte de um período libera o dia ou o período inteiro", async () => {
    const { deleted, releasedRanges } = mockAgendaWithBlocks({
      blocks: [
        { id: "ferias-1", date: day, startLocal: null, endLocal: null, reason: "Férias" },
        { id: "ferias-2", date: "2099-08-11", startLocal: null, endLocal: null, reason: "Férias" },
        { id: "ferias-3", date: "2099-08-12", startLocal: null, endLocal: null, reason: "Férias" },
      ],
    });
    const user = userEvent.setup();
    renderAgenda();

    const timeline = await findTimeline();
    expect(await within(timeline).findByRole("button", { name: "Liberar o dia inteiro" })).toBeVisible();
    const releaseRun = within(timeline).getByRole("button", {
      name: "Liberar o período de 10/08 a 12/08",
    });
    expect(releaseRun).toHaveTextContent("Liberar 10/08–12/08");
    await user.click(releaseRun);

    await waitFor(() => expect(releasedRanges).toEqual(["2099-08-10..2099-08-12"]));
    expect(deleted).toEqual([]);
    expect(
      await screen.findByRole("button", { name: /^10 de agosto de 2099, disponível/ }),
    ).toBeEnabled();
    expect(screen.queryByText("Próximas ausências")).not.toBeInTheDocument();
  });

  test("dia inteiro isolado só tem o Liberar do dia", async () => {
    mockAgendaWithBlocks({
      blocks: [{ id: "folga", date: day, startLocal: null, endLocal: null, reason: "Folga" }],
    });
    renderAgenda();

    const timeline = await findTimeline();
    expect(await within(timeline).findByRole("button", { name: "Liberar o dia inteiro" })).toBeVisible();
    expect(within(timeline).queryByRole("button", { name: /^Liberar o período/ })).not.toBeInTheDocument();
  });

  test("botão direito num dia de um período libera o período inteiro", async () => {
    const { deleted, releasedRanges } = mockAgendaWithBlocks({
      blocks: [
        { id: "ferias-1", date: day, startLocal: null, endLocal: null, reason: "Férias" },
        { id: "ferias-2", date: "2099-08-11", startLocal: null, endLocal: null, reason: "Férias" },
      ],
    });
    const user = userEvent.setup();
    renderAgenda();

    await screen.findByRole("button", { name: /^10 de agosto de 2099, bloqueado/ });
    const menu = await waitFor(() => {
      fireEvent.contextMenu(dayCell(/^10 de agosto de 2099/), { clientX: 120, clientY: 240 });
      return screen.getByRole("menu", { name: "10 de agosto de 2099" });
    });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Remover bloqueio do diaFérias",
      "Remover bloqueio de 10/08 a 11/082 dias · Férias",
    ]);
    await user.click(within(menu).getByRole("menuitem", { name: /Remover bloqueio de 10\/08 a 11\/08/ }));

    await waitFor(() => expect(releasedRanges).toEqual(["2099-08-10..2099-08-11"]));
    expect(deleted).toEqual([]);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  test("Bloquear vários dias… no botão direito abre o dia com o popover já na data final", async () => {
    const { posted, postedRanges } = mockAgendaWithBlocks();
    window.history.replaceState({}, "", "/app/agenda?date=2099-08-11");
    const user = userEvent.setup();
    renderAgenda();

    await screen.findByRole("button", { name: /^10 de agosto de 2099, disponível/ });
    const menu = await waitFor(() => {
      fireEvent.contextMenu(dayCell(/^10 de agosto de 2099/), { clientX: 120, clientY: 240 });
      return screen.getByRole("menu", { name: "10 de agosto de 2099" });
    });
    await user.click(within(menu).getByRole("menuitem", { name: /Bloquear vários dias/ }));

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(window.location.search).toBe("?date=2099-08-10");
    const dialog = await screen.findByRole("dialog", { name: "Bloquear 10/08/2099" });
    expect(within(dialog).getByLabelText("Até (opcional)")).toHaveFocus();
    expect(posted).toEqual([]);
    expect(postedRanges).toEqual([]);

    // Fechado, o popover não reabre sozinho ao sair do dia e voltar.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("recepção sem administração vê a faixa, mas não bloqueia nem libera", async () => {
    activeSession = session;
    mockAgendaWithBlocks({
      blocks: [{ id: "ferias", date: day, startLocal: null, endLocal: null, reason: "Férias" }],
    });
    renderAgenda();

    const timeline = await findTimeline();
    expect(
      await within(timeline).findByText("Dia inteiro bloqueado na agenda do médico."),
    ).toBeVisible();
    expect(within(timeline).queryByRole("button", { name: /^Liberar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Bloquear" })).not.toBeInTheDocument();
    expect(screen.queryByText("Próximas ausências")).not.toBeInTheDocument();
    // fireEvent devolve false quando alguém chamou preventDefault.
    expect(fireEvent.contextMenu(dayCell(/^10 de agosto de 2099/))).toBe(true);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    // A recepção também não busca a grade e os motivos, que só quem gerencia lê.
    expect(requestMock).not.toHaveBeenCalledWith(`/doctors/${doctorId}/schedule`);
  });
});
