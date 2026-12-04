import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PropsWithChildren } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import type {
  AuthResponse,
  ClinicMember,
  ClinicMembershipInvitationStatus,
  DoctorSchedule,
  UserClinicHealthcarePlans,
} from "../../api/types";
import { ApiError } from "../../api/client";
import { UnsavedChangesProvider } from "../../app/unsavedChanges";
import { TeamPage } from "./TeamPage";

const session: AuthResponse = {
  userId: "owner-user",
  name: "Ana Martins",
  email: "ana@centro.test",
  phone: "+5511988887777",
  clinicId: "clinic-1",
  clinicName: "Clínica Centro",
  userClinicId: "owner-membership",
  clinicRole: "Doctor",
  isAdmin: true,
  roles: ["Doctor", "Admin"],
  availableClinics: [{
    userClinicId: "owner-membership",
    clinicId: "clinic-1",
    clinicName: "Clínica Centro",
    role: "Doctor",
    isAdmin: true,
  }],
  tokens: {
    accessToken: "access",
    refreshToken: "refresh",
    accessTokenExpiresAtUtc: "2099-01-01T00:00:00Z",
  },
};

const members: ClinicMember[] = [
  {
    userClinicId: "owner-membership",
    userId: "owner-user",
    clinicId: "clinic-1",
    displayName: "Ana Martins",
    status: "Active",
    role: "Doctor",
    isAdmin: true,
    isOwner: true,
    email: "ana@centro.test",
    phone: "+5511988887777",
    emailConfirmedAtUtc: "2026-08-01T10:00:00Z",
    phoneConfirmedAtUtc: null,
    doctorProfile: {
      professionalAuthority: "CRM",
      professionalRegistrationNumber: "123",
      professionalRegistrationRegion: "SP",
      professionalRegistrationCountryCode: "BR",
      specialty: "Clínica médica",
      rqe: null,
      practiceAreas: null,
      bio: null,
      defaultAppointmentDurationMinutes: 30,
    },
    defaultAppointmentDurationSource: "Configured",
    sessionVersion: 1,
    createdAtUtc: "2026-08-01T10:00:00Z",
    updatedAtUtc: "2026-08-01T10:00:00Z",
  },
  {
    userClinicId: "nurse-membership",
    userId: "nurse-user",
    clinicId: "clinic-1",
    displayName: "Beatriz Lima",
    status: "Active",
    role: "Nurse",
    isAdmin: false,
    isOwner: false,
    email: "bia@centro.test",
    phone: "+5511977776666",
    emailConfirmedAtUtc: null,
    phoneConfirmedAtUtc: "2026-08-02T10:00:00Z",
    doctorProfile: null,
    defaultAppointmentDurationSource: null,
    sessionVersion: 1,
    createdAtUtc: "2026-08-02T10:00:00Z",
    updatedAtUtc: "2026-08-02T10:00:00Z",
  },
];

const statusCases: Array<
  [ClinicMembershipInvitationStatus, string, string]
> = [
  ["Queued", "Envio aguardando", "Expira em"],
  ["Sent", "Convite enviado", "Expira em"],
  ["Retrying", "Nova tentativa agendada", "Expira em"],
  ["Failed", "Falha na entrega", "Expira em"],
  ["Expired", "Convite expirado", "Expirou em"],
  ["Cancelled", "Convite cancelado", "Validade até"],
];

function invitedDoctor(
  invitationStatus: ClinicMembershipInvitationStatus = "Queued",
  overrides: Partial<ClinicMember> = {},
): ClinicMember {
  return {
    ...members[1],
    userClinicId: "doctor-membership",
    userId: "doctor-user",
    displayName: "Dra. Helena Martins",
    status: "Pending",
    role: "Doctor",
    phone: "+5511999998888",
    email: "helena@centro.test",
    emailConfirmedAtUtc: null,
    phoneConfirmedAtUtc: null,
    invitation: {
      status: invitationStatus,
      destinationMasked: "he***@centro.test",
      attemptNumber: 2,
      issuedAtUtc: "2026-08-29T12:00:00Z",
      expiresAtUtc: "2026-08-30T12:00:00Z",
      retryAtUtc:
        invitationStatus === "Retrying" ? "2026-08-29T12:05:00Z" : null,
      publicReference: "raw-secret-reference",
      providerResponse: "provider-internal-message",
    } as ClinicMember["invitation"],
    ...overrides,
  };
}

let requestMock = vi.fn();
let currentSession = session;
/**
 * A visão geral de um médico lê a agenda e os convênios dele. Os testes que não tratam disso
 * recebem respostas vazias para essas leituras; os que têm os próprios dados desligam o atalho.
 */
let stubOverviewQueries = true;

function overviewStub(path: string): unknown {
  const schedule = path.match(/^\/doctors\/([^/]+)\/schedule$/);
  if (schedule) {
    return { doctorUserId: schedule[1], slotDurationMinutes: 30, intervals: [], blocks: [] };
  }
  if (path === "/healthcare-plans") return [];
  const plans = path.match(/^\/clinics\/clinic-1\/members\/([^/]+)\/healthcare-plans$/);
  if (plans) return { userClinicId: plans[1], mode: "ClinicDefault", healthcarePlanIds: [] };
  return undefined;
}

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    session: currentSession,
    request: (path: string, init?: RequestInit) => {
      const stub = stubOverviewQueries && !init ? overviewStub(path) : undefined;
      if (stub !== undefined) return Promise.resolve(stub);
      // Sem `init` a chamada chega ao mock com um argumento só, como a tela a faz.
      return init === undefined ? requestMock(path) : requestMock(path, init);
    },
    refreshSession: vi.fn(),
  }),
}));

type User = ReturnType<typeof userEvent.setup>;

/** A linha da lista abre a visão geral do perfil. */
async function openProfile(user: User, name: string) {
  await user.click(await screen.findByRole("button", { name: `Abrir perfil de ${name}` }));
}

/** A edição do vínculo é uma tela à parte, aberta pelo "Editar vínculo" do perfil. */
async function openEditor(user: User, name: string) {
  await openProfile(user, name);
  await user.click(await screen.findByRole("link", { name: "Editar vínculo" }));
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

beforeEach(() => {
  // O editor mora na URL; cada teste começa na listagem.
  window.history.replaceState({}, "", "/app/equipe");
  currentSession = session;
  stubOverviewQueries = true;
  requestMock = vi.fn(async (path: string) => {
    if (path === "/clinics/clinic-1/members") return members;
    throw new Error(`Rota inesperada: ${path}`);
  });
});

test("lista vínculos com um papel, administração, status e confirmação de contatos", async () => {
  render(<Harness><TeamPage /></Harness>);

  expect(await screen.findByRole("heading", { level: 1, name: "Equipe" })).toBeVisible();
  const ownerRow = screen.getByRole("listitem", { name: /Ana Martins/ });
  // A linha não tem círculo de iniciais nem foto: começa pelo nome.
  expect(within(ownerRow).queryByText("AM")).not.toBeInTheDocument();
  expect(within(ownerRow).getByText("Médico")).toBeVisible();
  // Administração e Proprietária são ícones ao lado do nome, com o texto no nome acessível.
  expect(within(ownerRow).getByRole("img", { name: /^Administração\./ })).toBeVisible();
  expect(within(ownerRow).getByRole("img", { name: /^Proprietária\./ })).toBeVisible();
  expect(within(ownerRow).getByText("Ativo")).toBeVisible();
  // A linha abre o perfil pelo nome; não há botão Editar à parte.
  expect(
    within(ownerRow).getByRole("button", { name: "Abrir perfil de Ana Martins" }),
  ).toHaveTextContent("Ana Martins");
  expect(within(ownerRow).getByText(/@/)).toBeVisible();

  const nurseRow = screen.getByRole("listitem", { name: /Beatriz Lima/ });
  expect(within(nurseRow).getByText("Enfermagem")).toBeVisible();
  expect(within(nurseRow).queryByRole("img", { name: /^Administração\./ })).not.toBeInTheDocument();
  // Contato confirmado não aparece; só a falta de confirmação vira ícone.
  expect(screen.queryByText(/confirmado/i)).not.toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: /Aguardando confirmação/ }),
  ).not.toBeInTheDocument();
  expect(requestMock).toHaveBeenCalledWith("/clinics/clinic-1/members");
});

test("bloqueia suspensão e remoção administrativa do proprietário", async () => {
  const user = userEvent.setup();
  render(<Harness><TeamPage /></Harness>);
  await openProfile(user, "Ana Martins");

  // A situação do vínculo fica na visão geral; papel e administração, na edição.
  expect(await screen.findByRole("button", { name: "Suspender vínculo" })).toBeDisabled();
  await user.click(screen.getByRole("link", { name: "Editar vínculo" }));
  expect(screen.getByRole("checkbox", { name: /Administrador da clínica/ })).toBeDisabled();
  expect(screen.getByText(/O proprietário precisa permanecer ativo e administrador/i)).toBeVisible();
});

test("envia atualização e transição de status pelos endpoints do membership", async () => {
  const user = userEvent.setup();
  const calls: Array<{ path: string; body?: unknown }> = [];
  requestMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (!init) return members;
    calls.push({ path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    return path.endsWith("/status")
      ? { ...members[1], status: "Suspended" }
      : { ...members[1], isAdmin: true };
  });
  render(<Harness><TeamPage /></Harness>);
  await openEditor(user, "Beatriz Lima");
  await user.click(screen.getByRole("checkbox", { name: /Administrador da clínica/ }));
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));

  await waitFor(() => expect(calls[0]?.path).toBe("/clinics/clinic-1/members/nurse-membership"));
  expect(calls[0].body).toMatchObject({ role: "Nurse", isAdmin: true });
  expect(calls[0].body).not.toHaveProperty("roles");

  // Salvar volta para a visão geral, com o aviso, e é nela que o vínculo é suspenso.
  expect(await screen.findByText("Vínculo atualizado.")).toBeVisible();
  expect(window.location.pathname).toBe("/app/equipe/nurse-membership");
  await user.click(screen.getByRole("button", { name: "Suspender vínculo" }));
  await waitFor(() => expect(calls[1]).toEqual({
    path: "/clinics/clinic-1/members/nurse-membership/status",
    body: { status: "Suspended", reason: "Suspensão administrativa pela gestão de equipe" },
  }));
});

test("mostra o erro seguro da API sem descartar o formulário", async () => {
  const user = userEvent.setup();
  requestMock = vi.fn(async (_path: string, init?: RequestInit) => {
    if (!init) return members;
    throw new ApiError("A alteração deve preservar ao menos um contato confirmado no vínculo ativo.", 400);
  });
  render(<Harness><TeamPage /></Harness>);
  await openEditor(user, "Beatriz Lima");
  await user.click(screen.getByRole("checkbox", { name: /Administrador da clínica/ }));
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(/preservar ao menos um contato confirmado/i);
  expect(screen.getByRole("heading", { level: 1, name: "Editar vínculo" })).toBeVisible();
  expect(window.location.pathname).toBe("/app/equipe/nurse-membership/editar");
});

async function openHelenaProfile(user: User) {
  await openProfile(user, "Dra. Helena Martins");
}

test.each(statusCases)(
  "mostra no perfil o estado seguro %s com destino mascarado e validade",
  async (status, label, timingLabel) => {
    const user = userEvent.setup();
    requestMock = vi.fn(async () => [invitedDoctor(status)]);

    render(<Harness><TeamPage /></Harness>);
    await openHelenaProfile(user);

    const panel = await screen.findByRole("region", { name: label });
    expect(within(panel).getByText("he***@centro.test")).toBeVisible();
    expect(within(panel).getByText(new RegExp(timingLabel))).toHaveTextContent(
      "30 de agosto de 2026",
    );
    expect(screen.queryByText("raw-secret-reference")).not.toBeInTheDocument();
    expect(
      screen.queryByText("provider-internal-message"),
    ).not.toBeInTheDocument();
  },
);

test.each<[ClinicMembershipInvitationStatus, RegExp, boolean]>([
  ["Sent", /Convite enviado para he\*\*\*@centro\.test\. Expira em 30 de agosto de 2026/, false],
  ["Queued", /Convite sendo enviado para he\*\*\*@centro\.test/, false],
  ["Failed", /A entrega do convite para he\*\*\*@centro\.test falhou\. Reenvie o convite\./, true],
  ["Expired", /O convite expirou em 30 de agosto de 2026/, true],
  ["Cancelled", /O convite foi cancelado/, true],
])(
  "na lista, o convite %s vira só o ícone de aguardando confirmação",
  async (status, detail, needsNewInvitation) => {
    requestMock = vi.fn(async () => [invitedDoctor(status)]);
    render(<Harness><TeamPage /></Harness>);

    const row = await screen.findByRole("listitem", { name: "Dra. Helena Martins" });
    const icon = within(row).getByRole("img", { name: /^Aguardando confirmação\./ });
    expect(icon).toHaveAccessibleName(detail);
    expect(icon).toHaveAttribute("data-tone", needsNewInvitation ? "warning" : "neutral");
    expect(within(row).queryByText("Tentativa 2")).not.toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /Cancelar convite/ })).not.toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Reenviar convite para Dra. Helena Martins" })).toBeEnabled();
    expect(screen.queryByText("raw-secret-reference")).not.toBeInTheDocument();
  },
);

test("reenvia o convite pelo endpoint e atualiza a projeção da lista", async () => {
  const user = userEvent.setup();
  let member = invitedDoctor("Failed");
  requestMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/invitation/reissue")) {
      expect(init?.method).toBe("POST");
      member = invitedDoctor("Queued", {
        invitation: {
          ...member.invitation!,
          status: "Queued",
          attemptNumber: 3,
        },
      });
      return member.invitation;
    }
    return [member];
  });
  render(<Harness><TeamPage /></Harness>);

  await user.click(
    await screen.findByRole("button", {
      name: "Reenviar convite para Dra. Helena Martins",
    }),
  );

  expect(
    await screen.findByText("Novo convite enviado para he***@centro.test."),
  ).toBeVisible();
  expect(
    await screen.findByRole("img", { name: /Convite sendo enviado para he\*\*\*@centro\.test/ }),
  ).toBeInTheDocument();
  expect(requestMock).toHaveBeenCalledWith(
    "/clinics/clinic-1/members/doctor-membership/invitation/reissue",
    { method: "POST" },
  );
  await waitFor(() =>
    expect(
      requestMock.mock.calls.filter(
        ([path]) => path === "/clinics/clinic-1/members",
      ),
    ).toHaveLength(2),
  );
});

test("respeita Retry-After e bloqueia novo reenvio durante o cooldown", async () => {
  const user = userEvent.setup();
  const member = invitedDoctor("Sent");
  requestMock = vi.fn(async (path: string) => {
    if (path.endsWith("/invitation/reissue")) {
      throw new ApiError("rate_limited", 429, undefined, 12);
    }
    return [member];
  });
  render(<Harness><TeamPage /></Harness>);

  await user.click(
    await screen.findByRole("button", {
      name: "Reenviar convite para Dra. Helena Martins",
    }),
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Aguarde 12 segundos antes de reenviar.",
  );
  const waiting = screen.getByRole("button", {
    name: "Reenviar convite para Dra. Helena Martins em 12s",
  });
  expect(waiting).toBeDisabled();
  expect(waiting).toHaveTextContent("Reenviar em 12s");
  expect(screen.queryByText("rate_limited")).not.toBeInTheDocument();
});

test("exige confirmação para cancelar e mantém o vínculo pendente", async () => {
  const user = userEvent.setup();
  let member = invitedDoctor("Sent");
  requestMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/invitation") && init?.method === "DELETE") {
      member = invitedDoctor("Cancelled");
      return undefined;
    }
    return [member];
  });
  render(<Harness><TeamPage /></Harness>);
  await openHelenaProfile(user);

  await user.click(screen.getByRole("button", { name: "Cancelar convite" }));
  const confirmation = screen.getByRole("alertdialog", {
    name: "Cancelar convite de Dra. Helena Martins?",
  });
  expect(within(confirmation).getByText(/vínculo continuará pendente/i)).toBeVisible();
  expect(
    requestMock.mock.calls.some(([, init]) => init?.method === "DELETE"),
  ).toBe(false);

  await user.click(
    within(confirmation).getByRole("button", {
      name: "Confirmar cancelamento",
    }),
  );

  expect(await screen.findByText("Convite cancelado.")).toBeVisible();
  expect(
    await screen.findByRole("region", { name: "Convite cancelado" }),
  ).toBeVisible();
  // Cancelado não pode ser cancelado de novo; reenviar continua disponível.
  expect(screen.queryByRole("button", { name: "Cancelar convite" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reenviar convite" })).toBeEnabled();
  expect(requestMock).toHaveBeenCalledWith(
    "/clinics/clinic-1/members/doctor-membership/invitation",
    { method: "DELETE" },
  );
});

test("permite desistir do cancelamento sem chamar a API", async () => {
  const user = userEvent.setup();
  requestMock = vi.fn(async () => [invitedDoctor("Sent")]);
  render(<Harness><TeamPage /></Harness>);
  await openHelenaProfile(user);

  await user.click(screen.getByRole("button", { name: "Cancelar convite" }));
  await user.click(
    screen.getByRole("button", { name: "Manter convite" }),
  );

  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(
    requestMock.mock.calls.some(([, init]) => init?.method === "DELETE"),
  ).toBe(false);
});

test("explica no perfil a invalidação e o reenvio explícito ao editar e-mail pendente", async () => {
  const user = userEvent.setup();
  requestMock = vi.fn(async (path: string) => {
    if (path === "/clinics/clinic-1/members") return [invitedDoctor("Sent")];
    throw new Error(`Rota inesperada: ${path}`);
  });
  render(<Harness><TeamPage /></Harness>);

  await openHelenaProfile(user);

  expect(
    await screen.findByText(/o convite atual será invalidado/i),
  ).toHaveTextContent(/depois de salvar, use Reenviar convite/i);
});

test("oculta ações de convite de usuário sem capacidade administrativa", async () => {
  currentSession = { ...session, isAdmin: false, roles: ["Doctor"] };
  requestMock = vi.fn(async () => [invitedDoctor("Sent")]);
  render(<Harness><TeamPage /></Harness>);

  await screen.findByRole("listitem", { name: "Dra. Helena Martins" });
  expect(
    screen.queryByRole("button", { name: /Reenviar convite/ }),
  ).not.toBeInTheDocument();
  await openHelenaProfile(userEvent.setup());
  expect(
    screen.queryByRole("button", { name: /Reenviar convite/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Cancelar convite" }),
  ).not.toBeInTheDocument();
});

test("oculta ações de convite para proprietário mesmo quando pendente", async () => {
  requestMock = vi.fn(async () => [
    invitedDoctor("Sent", { isOwner: true }),
  ]);
  render(<Harness><TeamPage /></Harness>);

  await screen.findByRole("listitem", { name: "Dra. Helena Martins" });
  expect(
    screen.queryByRole("button", { name: /Reenviar convite/ }),
  ).not.toBeInTheDocument();
  await openHelenaProfile(userEvent.setup());
  expect(
    screen.queryByRole("button", { name: /Reenviar convite/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Cancelar convite" }),
  ).not.toBeInTheDocument();
});

test.each<[ClinicMembershipInvitationStatus, ClinicMember["status"]]>([
  ["Accepted", "Active"],
  ["Sent", "Active"],
  ["Accepted", "Suspended"],
])(
  "não mostra o convite %s de vínculo que já saiu de pendente (%s)",
  async (invitationStatus, memberStatus) => {
    requestMock = vi.fn(async () => [
      // Aceitar o convite confirma o e-mail; ativar à mão também exige contato confirmado.
      invitedDoctor(invitationStatus, {
        status: memberStatus,
        emailConfirmedAtUtc: "2026-08-29T13:00:00Z",
      }),
    ]);
    render(<Harness><TeamPage /></Harness>);

    await screen.findByRole("listitem", { name: "Dra. Helena Martins" });
    expect(screen.queryByText("he***@centro.test")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: /Aguardando confirmação/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Reenviar convite/ }),
    ).not.toBeInTheDocument();
  },
);

test("mostra erro seguro de reenvio e preserva as ações", async () => {
  const user = userEvent.setup();
  requestMock = vi.fn(async (path: string) => {
    if (path.endsWith("/invitation/reissue")) {
      throw new ApiError("resend-api-key=secret", 500);
    }
    return [invitedDoctor("Failed")];
  });
  render(<Harness><TeamPage /></Harness>);

  const reissue = await screen.findByRole("button", {
    name: "Reenviar convite para Dra. Helena Martins",
  });
  await user.click(reissue);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Não foi possível reenviar o convite.",
  );
  expect(screen.queryByText(/resend-api-key/i)).not.toBeInTheDocument();
  expect(reissue).toBeEnabled();
});

test("mostra erro seguro quando o cancelamento falha", async () => {
  const user = userEvent.setup();
  requestMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/invitation") && init?.method === "DELETE") {
      throw new ApiError("challenge-id=secret", 500);
    }
    return [invitedDoctor("Sent")];
  });
  render(<Harness><TeamPage /></Harness>);
  await openHelenaProfile(user);

  await user.click(screen.getByRole("button", { name: "Cancelar convite" }));
  await user.click(
    screen.getByRole("button", { name: "Confirmar cancelamento" }),
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Não foi possível cancelar o convite.",
  );
  expect(screen.queryByText(/challenge-id/i)).not.toBeInTheDocument();
  expect(screen.getByRole("alertdialog")).toBeVisible();
});

test("cadastro ocupa a tela sozinho, sem listagem nem botão de novo integrante", async () => {
  const user = userEvent.setup();
  render(<Harness><TeamPage /></Harness>);
  await user.click(await screen.findByRole("button", { name: "Novo integrante" }));

  expect(screen.getByRole("heading", { level: 1, name: "Novo integrante" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Novo integrante" })).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Lista de equipe" })).not.toBeInTheDocument();
  expect(screen.queryByRole("listitem", { name: /Ana Martins/ })).not.toBeInTheDocument();
  expect(window.location.search).toBe("?vinculo=novo");
});

test("link Equipe devolve a listagem durante um cadastro sem alterações", async () => {
  const user = userEvent.setup();
  render(<Harness><TeamPage /></Harness>);
  await user.click(await screen.findByRole("button", { name: "Novo integrante" }));
  await user.click(screen.getByRole("link", { name: "Equipe" }));

  expect(await screen.findByRole("region", { name: "Lista de equipe" })).toBeVisible();
  expect(screen.queryByRole("heading", { level: 1, name: "Novo integrante" })).not.toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("cancelar a edição sem alterações volta direto para o perfil", async () => {
  const user = userEvent.setup();
  render(<Harness><TeamPage /></Harness>);
  await openEditor(user, "Beatriz Lima");
  await user.click(screen.getByRole("button", { name: "Cancelar" }));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(await screen.findByRole("heading", { level: 1, name: "Beatriz Lima" })).toBeVisible();
  expect(window.location.pathname).toBe("/app/equipe/nurse-membership");
});

test("cancelar com dados preenchidos pede confirmação antes de descartar", async () => {
  const user = userEvent.setup();
  render(<Harness><TeamPage /></Harness>);
  await user.click(await screen.findByRole("button", { name: "Novo integrante" }));
  await user.type(screen.getByLabelText("Nome completo"), "Joana Ribeiro");
  await user.click(screen.getByRole("button", { name: "Cancelar" }));

  const dialog = screen.getByRole("dialog", { name: "Descartar alterações?" });
  await user.click(within(dialog).getByRole("button", { name: "Continuar editando" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Nome completo")).toHaveValue("Joana Ribeiro");

  await user.click(screen.getByRole("button", { name: "Cancelar" }));
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Descartar alterações" }),
  );
  expect(await screen.findByRole("region", { name: "Lista de equipe" })).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("sair pelo link com dados preenchidos também pede confirmação", async () => {
  const user = userEvent.setup();
  render(<Harness><TeamPage /></Harness>);
  await user.click(await screen.findByRole("button", { name: "Novo integrante" }));
  await user.type(screen.getByLabelText("Nome completo"), "Joana Ribeiro");
  await user.click(screen.getByRole("link", { name: "Equipe" }));

  expect(screen.getByRole("dialog", { name: "Descartar alterações?" })).toBeVisible();
  expect(screen.getByRole("heading", { level: 1, name: "Novo integrante" })).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Descartar alterações" }));
  expect(await screen.findByRole("region", { name: "Lista de equipe" })).toBeVisible();
});

test("depois de salvar, o formulário deixa de pedir confirmação", async () => {
  const user = userEvent.setup();
  requestMock = vi.fn(async (_path: string, init?: RequestInit) =>
    init ? { ...members[1], isAdmin: true } : members,
  );
  render(<Harness><TeamPage /></Harness>);
  await openEditor(user, "Beatriz Lima");
  await user.click(screen.getByRole("checkbox", { name: /Administrador da clínica/ }));
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));
  expect(await screen.findByText("Vínculo atualizado.")).toBeVisible();
  // Salvar leva de volta à visão geral do perfil, sem perguntar nada.
  expect(screen.getByRole("heading", { level: 1, name: "Beatriz Lima" })).toBeVisible();

  await user.click(screen.getByRole("link", { name: "Equipe" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(await screen.findByRole("region", { name: "Lista de equipe" })).toBeVisible();
});

const ownerSchedule: DoctorSchedule = {
  doctorUserId: "owner-user",
  slotDurationMinutes: 30,
  blocks: [],
  intervals: [
    { id: "interval-1", dayOfWeek: "Monday", startLocal: "08:00:00", endLocal: "12:00:00" },
  ],
};

const planCatalog = [
  { id: "plan-unimed", name: "Unimed" },
  { id: "plan-amil", name: "Amil" },
];
const ownerPlans: UserClinicHealthcarePlans = {
  userClinicId: "owner-membership",
  mode: "ClinicDefault",
  healthcarePlanIds: ["plan-unimed"],
};

/**
 * API da equipe com a agenda e os convênios da médica proprietária; guarda as gravações
 * na ordem. A clínica aceita Unimed e Amil, e só Unimed é padrão.
 */
function mockTeamWithSchedule(
  options: {
    scheduleSave?: () => DoctorSchedule;
    plansSave?: () => UserClinicHealthcarePlans;
  } = {},
) {
  const writes: Array<{ method: string; path: string; body: unknown }> = [];
  stubOverviewQueries = false;
  requestMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (!init) {
      if (path === "/clinics/clinic-1/members") return members;
      if (path === "/doctors/owner-user/schedule") return ownerSchedule;
      if (path === "/healthcare-plans") return planCatalog;
      if (path === "/clinics/current/healthcare-plans") {
        return {
          healthcarePlanIds: ["plan-unimed", "plan-amil"],
          defaultHealthcarePlanIds: ["plan-unimed"],
        };
      }
      if (path === "/clinics/clinic-1/members/owner-membership/healthcare-plans") {
        return ownerPlans;
      }
      throw new Error(`Rota inesperada: ${path}`);
    }
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    writes.push({ method: init.method ?? "GET", path, body });
    if (path === "/clinics/clinic-1/members") {
      return { userId: "new-user", userClinicId: "new-membership" };
    }
    if (path.endsWith("/schedule")) {
      return options.scheduleSave
        ? options.scheduleSave()
        : { ...ownerSchedule, intervals: [] };
    }
    if (path.endsWith("/healthcare-plans")) {
      return options.plansSave
        ? options.plansSave()
        : {
            userClinicId: path.split("/")[4],
            mode: body.mode,
            healthcarePlanIds: body.healthcarePlanIds,
          };
    }
    return members[0];
  });
  return writes;
}

test("cadastra o médico e grava a disponibilidade no usuário recém-criado", async () => {
  const user = userEvent.setup();
  const writes = mockTeamWithSchedule();
  render(<Harness><TeamPage /></Harness>);
  await user.click(await screen.findByRole("button", { name: "Novo integrante" }));

  await user.type(screen.getByLabelText("Nome completo"), "Rui Antunes");
  await user.type(screen.getByLabelText("Documento"), "12345678901");
  await user.type(screen.getByLabelText("E-mail na clínica"), "rui@centro.test");
  await user.type(screen.getByLabelText("Telefone"), "11999998888");
  await user.click(screen.getByRole("radio", { name: /Médico/ }));
  await user.selectOptions(screen.getByLabelText("Duração padrão da consulta"), "40");
  expect(
    screen.getByRole("button", { name: "Sobre Disponibilidade de atendimento" }),
  ).toHaveAccessibleDescription(
    /Os horários passam a ser oferecidos na agenda quando o convite for aceito/i,
  );
  await user.click(screen.getByRole("checkbox", { name: /Quarta-feira/ }));
  await user.click(screen.getByRole("button", { name: "Adicionar integrante" }));

  expect(
    await screen.findByText(
      "Integrante adicionado. O convite está sendo enviado para rui@centro.test.",
    ),
  ).toBeVisible();
  expect(writes.map((write) => `${write.method} ${write.path}`)).toEqual([
    "POST /clinics/clinic-1/members",
    "PUT /doctors/new-user/schedule",
  ]);
  expect(writes[1].body).toEqual({
    defaultAppointmentDurationMinutes: 40,
    intervals: [{ dayOfWeek: "Wednesday", startLocal: "08:00", endLocal: "12:00" }],
  });
});

test("cadastra o médico e grava os convênios no vínculo recém-criado", async () => {
  const user = userEvent.setup();
  const writes = mockTeamWithSchedule();
  render(<Harness><TeamPage /></Harness>);
  await user.click(await screen.findByRole("button", { name: "Novo integrante" }));

  await user.type(screen.getByLabelText("Nome completo"), "Rui Antunes");
  await user.type(screen.getByLabelText("Documento"), "12345678901");
  await user.type(screen.getByLabelText("E-mail na clínica"), "rui@centro.test");
  await user.type(screen.getByLabelText("Telefone"), "11999998888");
  await user.click(screen.getByRole("radio", { name: /Médico/ }));
  await user.selectOptions(screen.getByLabelText("Duração padrão da consulta"), "30");
  await user.click(await screen.findByRole("radio", { name: /Personalizado/ }));
  // Em personalizado o rótulo do convênio padrão ganha "(padrão da clínica)".
  await user.click(screen.getByRole("checkbox", { name: /Unimed/ }));
  await user.click(screen.getByRole("checkbox", { name: "Amil" }));
  await user.click(screen.getByRole("button", { name: "Adicionar integrante" }));

  expect(
    await screen.findByText(
      "Integrante adicionado. O convite está sendo enviado para rui@centro.test.",
    ),
  ).toBeVisible();
  expect(writes.map((write) => `${write.method} ${write.path}`)).toEqual([
    "POST /clinics/clinic-1/members",
    "PUT /clinics/clinic-1/members/new-membership/healthcare-plans",
  ]);
  // Personalizar parte do padrão (Unimed); a escolha final ficou só com Amil.
  expect(writes[1].body).toEqual({ mode: "Custom", healthcarePlanIds: ["plan-amil"] });
});

test("perfil do médico abre na visão geral de leitura, com uma aba por rota", async () => {
  const user = userEvent.setup();
  mockTeamWithSchedule();
  render(<Harness><TeamPage /></Harness>);
  await openProfile(user, "Ana Martins");

  expect(window.location.pathname).toBe("/app/equipe/owner-membership");
  expect(screen.getByRole("heading", { level: 1, name: "Ana Martins" })).toBeVisible();
  expect(screen.getByText("ana@centro.test · +5511988887777")).toBeVisible();
  const tabs = within(screen.getByRole("navigation", { name: "Seções do perfil" }));
  expect(tabs.getByRole("link", { name: "Visão geral" })).toHaveAttribute("aria-current", "page");
  expect(tabs.queryByRole("link", { name: "Vínculo" })).not.toBeInTheDocument();
  // A edição é uma tela à parte, como "Editar cadastro" do paciente.
  expect(screen.getByRole("link", { name: "Editar vínculo" })).toHaveAttribute(
    "href",
    "/app/equipe/owner-membership/editar",
  );
  expect(screen.queryByRole("button", { name: "Salvar vínculo" })).not.toBeInTheDocument();

  // A visão geral resume o vínculo, o perfil médico, a semana e os convênios, só para ler.
  const clinicData = screen.getByRole("region", { name: "Dados nesta clínica" });
  expect(within(clinicData).getByText("ana@centro.test")).toBeVisible();
  expect(within(clinicData).getByText("Médico")).toBeVisible();
  const doctorProfile = screen.getByRole("region", { name: "Perfil médico nesta clínica" });
  expect(within(doctorProfile).getByText("CRM 123 · SP")).toBeVisible();
  const availability = screen.getByRole("region", { name: "Disponibilidade" });
  expect(await within(availability).findByText("08:00–12:00")).toBeVisible();
  expect(within(availability).getByText("Segunda-feira")).toBeVisible();
  expect(within(availability).getByText("Nenhuma registrada")).toBeVisible();
  const plans = screen.getByRole("region", { name: "Convênios aceitos" });
  expect(await within(plans).findByText("Unimed")).toBeVisible();
  expect(within(plans).queryByText("Amil")).not.toBeInTheDocument();
  expect(within(plans).getByText("Segue o padrão da clínica.")).toBeVisible();
  expect(
    screen.queryByRole("heading", { name: "Disponibilidade de atendimento" }),
  ).not.toBeInTheDocument();

  await user.click(tabs.getByRole("link", { name: "Disponibilidade" }));
  expect(window.location.pathname).toBe("/app/equipe/owner-membership/disponibilidade");
  expect(
    await screen.findByRole("heading", { name: "Disponibilidade de atendimento" }),
  ).toBeVisible();
  expect(
    screen.queryByRole("region", { name: "Perfil médico nesta clínica" }),
  ).not.toBeInTheDocument();

  await user.click(tabs.getByRole("link", { name: "Convênios" }));
  expect(window.location.pathname).toBe("/app/equipe/owner-membership/convenios");
  expect(await screen.findByRole("radio", { name: /Padrão da clínica/ })).toBeChecked();
});

test("aba Disponibilidade salva só a semana e Editar vínculo grava a duração nova", async () => {
  const user = userEvent.setup();
  window.history.replaceState({}, "", "/app/equipe/owner-membership/disponibilidade");
  const writes = mockTeamWithSchedule({
    scheduleSave: () => ({ ...ownerSchedule, slotDurationMinutes: 45 }),
  });
  render(<Harness><TeamPage /></Harness>);

  expect(await screen.findByLabelText("Segunda-feira, período 1, início")).toHaveValue("08:00");
  await user.click(screen.getByRole("checkbox", { name: /Terça-feira/ }));
  await user.click(screen.getByRole("button", { name: "Salvar disponibilidade" }));

  expect(await screen.findByText("Disponibilidade atualizada.")).toBeVisible();
  expect(writes.map((write) => `${write.method} ${write.path}`)).toEqual([
    "PUT /doctors/owner-user/schedule",
  ]);
  expect(writes[0].body).toEqual({
    defaultAppointmentDurationMinutes: 30,
    intervals: [
      { dayOfWeek: "Monday", startLocal: "08:00", endLocal: "12:00" },
      { dayOfWeek: "Tuesday", startLocal: "08:00", endLocal: "12:00" },
    ],
  });

  // A duração salva com a semana é a do vínculo: salvar o vínculo não volta a 30.
  await user.click(screen.getByRole("link", { name: "Editar vínculo" }));
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));
  expect(await screen.findByText("Vínculo atualizado.")).toBeVisible();
  expect(writes[1].path).toBe("/clinics/clinic-1/members/owner-membership");
  expect(writes[1].body).toMatchObject({
    doctorProfile: { defaultAppointmentDurationMinutes: 45 },
  });
});

test("aba Convênios salva só os convênios do médico", async () => {
  const user = userEvent.setup();
  window.history.replaceState({}, "", "/app/equipe/owner-membership/convenios");
  const writes = mockTeamWithSchedule();
  render(<Harness><TeamPage /></Harness>);

  expect(await screen.findByRole("radio", { name: /Padrão da clínica/ })).toBeChecked();
  const group = screen.getByRole("group", { name: "Convênios atendidos por Ana Martins" });
  expect(within(group).getByRole("checkbox", { name: "Unimed" })).toBeChecked();

  await user.click(screen.getByRole("radio", { name: /Personalizado/ }));
  await user.click(screen.getByRole("checkbox", { name: "Amil" }));
  await user.click(screen.getByRole("button", { name: "Salvar convênios" }));

  expect(await screen.findByText("Convênios atualizados.")).toBeVisible();
  expect(writes.map((write) => `${write.method} ${write.path}`)).toEqual([
    "PUT /clinics/clinic-1/members/owner-membership/healthcare-plans",
  ]);
  expect(writes[0].body).toEqual({
    mode: "Custom",
    healthcarePlanIds: ["plan-unimed", "plan-amil"],
  });
});

test("sair da edição com o vínculo alterado pede confirmação antes de descartar", async () => {
  const user = userEvent.setup();
  mockTeamWithSchedule();
  render(<Harness><TeamPage /></Harness>);
  await openEditor(user, "Ana Martins");
  await user.selectOptions(screen.getByLabelText("Áreas de atuação"), "Endoscopia digestiva");
  await user.click(screen.getByRole("button", { name: "Adicionar" }));

  // A trilha leva de volta ao perfil: é um link e passa pelo aviso.
  await user.click(screen.getByRole("link", { name: "Ana Martins" }));

  expect(screen.getByRole("dialog", { name: "Descartar alterações?" })).toBeVisible();
  expect(window.location.pathname).toBe("/app/equipe/owner-membership/editar");
  await user.click(screen.getByRole("button", { name: "Continuar editando" }));
  expect(
    within(screen.getByRole("list", { name: "Áreas de atuação escolhidas" })).getByText(
      "Endoscopia digestiva",
    ),
  ).toBeVisible();
});

test("quem não é médico não tem abas e volta à visão geral ao abrir a disponibilidade", async () => {
  window.history.replaceState({}, "", "/app/equipe/nurse-membership/disponibilidade");
  // Sem o atalho: a agenda de quem não é médico não pode nem ser pedida.
  stubOverviewQueries = false;
  render(<Harness><TeamPage /></Harness>);

  expect(await screen.findByRole("region", { name: "Dados nesta clínica" })).toBeVisible();
  expect(window.location.pathname).toBe("/app/equipe/nurse-membership");
  expect(screen.getByRole("heading", { level: 1, name: "Beatriz Lima" })).toBeVisible();
  expect(screen.queryByRole("navigation", { name: "Seções do perfil" })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("region", { name: "Perfil médico nesta clínica" }),
  ).not.toBeInTheDocument();
  expect(
    requestMock.mock.calls.some(([path]) => String(path).includes("/schedule")),
  ).toBe(false);
});

test("o link antigo do editor leva ao perfil e um vínculo inexistente volta à lista", async () => {
  window.history.replaceState({}, "", "/app/equipe?vinculo=owner-membership");
  const { unmount } = render(<Harness><TeamPage /></Harness>);
  await waitFor(() =>
    expect(window.location.pathname).toBe("/app/equipe/owner-membership"),
  );
  expect(window.location.search).toBe("");
  expect(await screen.findByRole("heading", { level: 1, name: "Ana Martins" })).toBeVisible();
  unmount();

  window.history.replaceState({}, "", "/app/equipe/vinculo-de-outra-clinica");
  render(<Harness><TeamPage /></Harness>);
  expect(await screen.findByRole("region", { name: "Lista de equipe" })).toBeVisible();
  expect(window.location.pathname).toBe("/app/equipe");
});

test("promover a médico avisa que disponibilidade e convênios ficam nas abas", async () => {
  const user = userEvent.setup();
  const promoted: ClinicMember = {
    ...members[1],
    role: "Doctor",
    doctorProfile: { ...members[0].doctorProfile!, defaultAppointmentDurationMinutes: 40 },
  };
  // Depois de salvar, a lista que volta da API já traz o vínculo de médico.
  let saved = false;
  requestMock = vi.fn(async (_path: string, init?: RequestInit) => {
    if (!init) return saved ? [members[0], promoted] : members;
    saved = true;
    return promoted;
  });
  render(<Harness><TeamPage /></Harness>);
  await openEditor(user, "Beatriz Lima");
  await user.click(screen.getByRole("radio", { name: /Médico/ }));
  await user.selectOptions(screen.getByLabelText("Duração padrão da consulta"), "40");
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));

  expect(
    await screen.findByText(
      "Vínculo atualizado. Defina a disponibilidade e os convênios nas abas do perfil.",
    ),
  ).toBeVisible();
  const tabs = within(screen.getByRole("navigation", { name: "Seções do perfil" }));
  expect(tabs.getByRole("link", { name: "Disponibilidade" })).toHaveAttribute(
    "href",
    "/app/equipe/nurse-membership/disponibilidade",
  );
});

test("cadastro com horários que falham abre a aba Disponibilidade do novo médico", async () => {
  const user = userEvent.setup();
  const created: ClinicMember = {
    ...invitedDoctor("Queued"),
    userClinicId: "new-membership",
    userId: "new-user",
    displayName: "Rui Antunes",
  };
  let createdYet = false;
  stubOverviewQueries = false;
  requestMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (!init) {
      if (path === "/clinics/clinic-1/members") {
        return createdYet ? [...members, created] : members;
      }
      if (path === "/doctors/new-user/schedule") {
        return { ...ownerSchedule, doctorUserId: "new-user", intervals: [] };
      }
      if (path === "/healthcare-plans") return planCatalog;
      if (path === "/clinics/current/healthcare-plans") {
        return { healthcarePlanIds: ["plan-unimed"], defaultHealthcarePlanIds: ["plan-unimed"] };
      }
      throw new Error(`Rota inesperada: ${path}`);
    }
    if (path === "/clinics/clinic-1/members") {
      createdYet = true;
      return { userId: "new-user", userClinicId: "new-membership" };
    }
    throw new ApiError("Os intervalos de um mesmo dia não podem se sobrepor.", 400);
  });
  render(<Harness><TeamPage /></Harness>);
  await user.click(await screen.findByRole("button", { name: "Novo integrante" }));

  await user.type(screen.getByLabelText("Nome completo"), "Rui Antunes");
  await user.type(screen.getByLabelText("Documento"), "12345678901");
  await user.type(screen.getByLabelText("E-mail na clínica"), "rui@centro.test");
  await user.type(screen.getByLabelText("Telefone"), "11999998888");
  await user.click(screen.getByRole("radio", { name: /Médico/ }));
  await user.selectOptions(screen.getByLabelText("Duração padrão da consulta"), "30");
  await user.click(screen.getByRole("checkbox", { name: /Quarta-feira/ }));
  await user.click(screen.getByRole("button", { name: "Adicionar integrante" }));

  await waitFor(() =>
    expect(window.location.pathname).toBe("/app/equipe/new-membership/disponibilidade"),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Integrante adicionado e convite enviado por e-mail, mas os horários não foram salvos. Os intervalos de um mesmo dia não podem se sobrepor. Defina a disponibilidade nas abas do perfil e salve novamente.",
  );
  expect(screen.getByRole("heading", { level: 1, name: "Rui Antunes" })).toBeVisible();
  expect(
    await screen.findByRole("heading", { name: "Disponibilidade de atendimento" }),
  ).toBeVisible();
});
