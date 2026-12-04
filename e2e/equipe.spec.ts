import { expect, test, type Page } from "@playwright/test";

const clinicId = "clinic-1";
const session = {
  userId: "owner-user",
  name: "Ana Martins",
  email: "ana@centro.test",
  phone: "+5511988887777",
  clinicId,
  clinicName: "Clínica Centro",
  userClinicId: "owner-membership",
  clinicRole: "Secretary",
  isAdmin: true,
  roles: ["Secretary", "Admin"],
  availableClinics: [
    {
      userClinicId: "owner-membership",
      clinicId,
      clinicName: "Clínica Centro",
      role: "Secretary",
      isAdmin: true,
    },
  ],
  tokens: {
    accessToken: "access",
    refreshToken: "refresh",
    accessTokenExpiresAtUtc: "2099-01-01T00:00:00Z",
  },
};

const owner = {
  userClinicId: "owner-membership",
  userId: "owner-user",
  clinicId,
  displayName: "Ana Martins",
  status: "Active",
  role: "Secretary",
  isAdmin: true,
  isOwner: true,
  email: "ana@centro.test",
  phone: "+5511988887777",
  emailConfirmedAtUtc: "2026-08-01T10:00:00Z",
  phoneConfirmedAtUtc: null,
  doctorProfile: null,
  defaultAppointmentDurationSource: null,
  sessionVersion: 1,
  createdAtUtc: "2026-08-01T10:00:00Z",
  updatedAtUtc: "2026-08-01T10:00:00Z",
};

const doctor = {
  userClinicId: "doctor-membership",
  userId: "doctor-user",
  clinicId,
  displayName: "Dra. Helena Martins",
  documentCountryCode: "BR",
  documentType: "CPF",
  document: "52998224725",
  documentMasked: "***.982.247-**",
  status: "Active",
  role: "Doctor",
  isAdmin: false,
  isOwner: false,
  email: "helena@centro.test",
  phone: "+5511999998888",
  emailConfirmedAtUtc: "2026-08-20T10:00:00Z",
  phoneConfirmedAtUtc: null,
  doctorProfile: {
    professionalAuthority: "CRM",
    professionalRegistrationNumber: "12345",
    professionalRegistrationRegion: "SP",
    professionalRegistrationCountryCode: "BR",
    specialty: "Gastroenterologia",
    practiceAreas: "Endoscopia",
    bio: "Atendimento clínico.",
    defaultAppointmentDurationMinutes: 30,
  },
  defaultAppointmentDurationSource: "Configured",
  sessionVersion: 2,
  createdAtUtc: "2026-08-01T10:00:00Z",
  updatedAtUtc: "2026-08-20T10:00:00Z",
};

type InvitationStatus =
  | "Queued"
  | "Sent"
  | "Retrying"
  | "Failed"
  | "Expired"
  | "Cancelled"
  | "Accepted";

function invitationSummary(status: InvitationStatus) {
  return {
    status,
    destinationMasked: "he***@centro.test",
    attemptNumber: 2,
    issuedAtUtc: "2099-08-29T12:00:00Z",
    expiresAtUtc: "2099-08-30T12:00:00Z",
    retryAtUtc: status === "Retrying" ? "2099-08-29T12:05:00Z" : null,
    publicReference: "raw-invitation-secret",
    providerResponse: "provider-internal-detail",
  };
}

function pendingDoctor(status: InvitationStatus = "Sent") {
  return {
    ...doctor,
    status: "Pending",
    emailConfirmedAtUtc: null,
    invitation: invitationSummary(status),
  };
}

async function mockInvitationTeam(
  page: Page,
  initialMember = pendingDoctor(),
  options: { rateLimited?: boolean } = {},
) {
  const state = {
    member: initialMember,
    reissueRequests: 0,
    cancelRequests: 0,
    updateRequests: 0,
  };
  await page.route(`**/clinics/${clinicId}/members**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === `/clinics/${clinicId}/members/summary`) {
      return route.fulfill({ status: 200, json: [owner, state.member] });
    }
    if (path === `/clinics/${clinicId}/members`) {
      return route.fulfill({ status: 200, json: [owner, state.member] });
    }
    if (path.endsWith("/invitation/reissue")) {
      state.reissueRequests += 1;
      if (options.rateLimited) {
        return route.fulfill({
          status: 429,
          headers: {
            "Access-Control-Expose-Headers": "Retry-After",
            "Retry-After": "12",
          },
          json: { status: "rate_limited" },
        });
      }
      state.member = {
        ...state.member,
        invitation: {
          ...invitationSummary("Queued"),
          attemptNumber: state.member.invitation.attemptNumber + 1,
        },
      };
      return route.fulfill({ status: 200, json: state.member.invitation });
    }
    if (path.endsWith("/invitation") && request.method() === "DELETE") {
      state.cancelRequests += 1;
      state.member = {
        ...state.member,
        status: "Pending",
        invitation: invitationSummary("Cancelled"),
      };
      return route.fulfill({ status: 204 });
    }
    if (
      path.endsWith(`/members/${doctor.userClinicId}`) &&
      request.method() === "PUT"
    ) {
      state.updateRequests += 1;
      const payload = request.postDataJSON() as Record<string, unknown>;
      state.member = {
        ...state.member,
        email: String(payload.email),
        invitation: invitationSummary("Cancelled"),
      };
      return route.fulfill({ status: 200, json: state.member });
    }
    return route.fulfill({ status: 404, json: { title: "Not found" } });
  });
  return state;
}

async function authenticate(page: Page) {
  await page.addInitScript((value) => {
    sessionStorage.setItem("clinicflow.session", JSON.stringify(value));
  }, session);
  await page.route(`**/clinics/${clinicId}/members/summary`, (route) =>
    route.fulfill({ status: 200, json: [owner, doctor] }),
  );
  await page.route("**/patients?includeInactive=true", (route) =>
    route.fulfill({ status: 200, json: [] }),
  );
  // A aba Disponibilidade do perfil do médico carrega a semana de atendimento.
  await page.route("**/doctors/*/schedule", (route) =>
    route.fulfill({ status: 200, json: emptySchedule }),
  );
  // E a aba Convênios: catálogo, teto da clínica e a lista do médico.
  await page.route("**/healthcare-plans", (route) =>
    route.fulfill({ status: 200, json: planCatalog }),
  );
  await page.route("**/clinics/current/healthcare-plans", (route) =>
    route.fulfill({ status: 200, json: clinicPlans }),
  );
  await page.route(`**/clinics/${clinicId}/members/*/healthcare-plans`, (route) =>
    route.fulfill({ status: 200, json: doctorDefaultPlans }),
  );
}

const planCatalog = [
  { id: "plan-amil", name: "Amil" },
  { id: "plan-bradesco", name: "Bradesco Saúde" },
  { id: "plan-sulamerica", name: "SulAmérica" },
  { id: "plan-unimed", name: "Unimed" },
];

/** A clínica aceita três convênios do catálogo; Amil e Unimed são o padrão. */
const clinicPlans = {
  healthcarePlanIds: ["plan-amil", "plan-bradesco", "plan-unimed"],
  defaultHealthcarePlanIds: ["plan-amil", "plan-unimed"],
};

const doctorDefaultPlans = {
  userClinicId: "doctor-membership",
  mode: "ClinicDefault",
  healthcarePlanIds: ["plan-amil", "plan-unimed"],
};

const emptySchedule = {
  doctorUserId: "doctor-user",
  slotDurationMinutes: 30,
  intervals: [],
  blocks: [],
};

test("administração define a disponibilidade na aba do perfil do médico", async ({
  page,
}) => {
  await authenticate(page);
  const writes: string[] = [];
  let schedulePayload: Record<string, unknown> | undefined;
  await page.route(`**/clinics/${clinicId}/members`, (route) =>
    route.fulfill({ status: 200, json: [owner, doctor] }),
  );
  await page.route(`**/clinics/${clinicId}/members/${doctor.userClinicId}`, (route) => {
    writes.push("vínculo");
    return route.fulfill({ status: 200, json: doctor });
  });
  await page.route(`**/doctors/${doctor.userId}/schedule`, (route) => {
    if (route.request().method() !== "PUT") {
      return route.fulfill({ status: 200, json: emptySchedule });
    }
    writes.push("horários");
    schedulePayload = route.request().postDataJSON();
    return route.fulfill({
      status: 200,
      json: {
        ...emptySchedule,
        intervals: [
          { id: "interval-1", dayOfWeek: "Monday", startLocal: "08:00:00", endLocal: "12:00:00" },
          { id: "interval-2", dayOfWeek: "Monday", startLocal: "13:00:00", endLocal: "17:00:00" },
        ],
      },
    });
  });

  await page.goto(`/app/equipe/${doctor.userClinicId}/disponibilidade`);
  await expect(
    page.getByRole("heading", { name: "Disponibilidade de atendimento" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: doctor.displayName })).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Seções do perfil" });
  await expect(tabs.getByRole("link", { name: "Disponibilidade" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.getByRole("checkbox", { name: /Segunda-feira/ }).check();
  await page.getByRole("button", { name: "Adicionar período em Segunda-feira" }).click();
  await page.getByLabel("Segunda-feira, período 2, início").fill("13:00");
  await page.getByLabel("Segunda-feira, período 2, fim").fill("17:00");
  await page.screenshot({
    path: "/private/tmp/clinicflow-team-availability-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Salvar disponibilidade" }).click();

  await expect(page.getByText("Disponibilidade atualizada.")).toBeVisible();
  // A aba salva só a semana; o vínculo tem o próprio salvar.
  expect(writes).toEqual(["horários"]);
  expect(schedulePayload).toEqual({
    defaultAppointmentDurationMinutes: 30,
    intervals: [
      { dayOfWeek: "Monday", startLocal: "08:00", endLocal: "12:00" },
      { dayOfWeek: "Monday", startLocal: "13:00", endLocal: "17:00" },
    ],
  });
  await expect(page.getByLabel("Segunda-feira, período 2, início")).toHaveValue("13:00");

  // No celular a semana cabe sem rolagem horizontal e os alvos seguem com 44 px.
  await page.setViewportSize({ width: 390, height: 844 });
  const remove = page.getByRole("button", { name: "Remover período 2 de Segunda-feira" });
  await remove.scrollIntoViewIfNeeded();
  const box = await remove.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "/private/tmp/clinicflow-team-availability-mobile.png",
    fullPage: true,
  });
});

test("administração define os convênios na aba do perfil do médico", async ({ page }) => {
  await authenticate(page);
  const writes: string[] = [];
  let plansPayload: Record<string, unknown> | undefined;
  await page.route(`**/clinics/${clinicId}/members`, (route) =>
    route.fulfill({ status: 200, json: [owner, doctor] }),
  );
  await page.route(`**/clinics/${clinicId}/members/${doctor.userClinicId}`, (route) => {
    writes.push("vínculo");
    return route.fulfill({ status: 200, json: doctor });
  });
  await page.route(
    `**/clinics/${clinicId}/members/${doctor.userClinicId}/healthcare-plans`,
    (route) => {
      if (route.request().method() !== "PUT") {
        return route.fulfill({ status: 200, json: doctorDefaultPlans });
      }
      writes.push("convênios");
      plansPayload = route.request().postDataJSON();
      return route.fulfill({
        status: 200,
        json: {
          userClinicId: doctor.userClinicId,
          mode: "Custom",
          healthcarePlanIds: ["plan-amil", "plan-bradesco"],
        },
      });
    },
  );

  await page.goto(`/app/equipe/${doctor.userClinicId}/convenios`);
  await expect(page.getByRole("heading", { name: "Convênios", exact: true })).toBeVisible();
  // No padrão da clínica a lista aparece travada, só com os convênios aceitos.
  const plans = page.getByRole("group", {
    name: "Convênios atendidos por Dra. Helena Martins",
  });
  await expect(plans.getByRole("checkbox", { name: "Amil" })).toBeDisabled();
  await expect(plans.getByRole("checkbox", { name: "Amil" })).toBeChecked();
  await expect(plans.getByRole("checkbox", { name: "Bradesco Saúde" })).not.toBeChecked();
  await expect(plans.getByRole("checkbox", { name: /SulAmérica/ })).toHaveCount(0);
  await page.screenshot({
    path: "/private/tmp/clinicflow-team-plans-default-desktop.png",
    fullPage: true,
  });

  await page.getByRole("radio", { name: /Personalizado/ }).check();
  await plans.getByRole("checkbox", { name: "Bradesco Saúde" }).check();
  await plans.getByRole("checkbox", { name: /Unimed/ }).uncheck();
  await expect(page.getByText("Difere do padrão:")).toBeVisible();
  await page.screenshot({
    path: "/private/tmp/clinicflow-team-plans-custom-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Salvar convênios" }).click();

  await expect(page.getByText("Convênios atualizados.")).toBeVisible();
  expect(writes).toEqual(["convênios"]);
  expect(plansPayload).toEqual({
    mode: "Custom",
    healthcarePlanIds: ["plan-amil", "plan-bradesco"],
  });
  await expect(page.getByRole("radio", { name: /Personalizado/ })).toBeChecked();

  // No celular as opções empilham, sem rolagem horizontal, e os alvos seguem com 44 px.
  await page.setViewportSize({ width: 390, height: 844 });
  const option = page.locator("label", { hasText: "Bradesco Saúde" });
  await option.scrollIntoViewIfNeeded();
  const box = await option.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "/private/tmp/clinicflow-team-plans-mobile.png",
    fullPage: true,
  });
});

test("administração cria médico por documento com contato e duração contextuais", async ({
  page,
}) => {
  await authenticate(page);
  const members: Array<Record<string, unknown>> = [owner];
  let payload: Record<string, unknown> | undefined;
  await page.route(`**/clinics/${clinicId}/members`, async (route) => {
    if (route.request().method() === "POST") {
      payload = route.request().postDataJSON();
      members.push(pendingDoctor("Queued"));
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 200, json: members });
  });

  await page.goto("/app/equipe");
  await expect(
    page.getByRole("listitem", { name: "Ana Martins" }),
  ).toBeVisible();
  const createMember = page.getByRole("button", { name: "Novo integrante" });
  await expect(createMember).toBeVisible();
  await createMember.click();
  await page.getByLabel("Nome completo").fill("Dra. Helena Martins");
  await page.getByRole("textbox", { name: "Documento", exact: true }).fill("41288732090");
  // O campo mostra o CPF com a máscara; a API recebe só os dígitos (conferido no payload).
  await expect(page.getByRole("textbox", { name: "Documento", exact: true }))
    .toHaveValue("412.887.320-90");
  await page.getByLabel("E-mail na clínica").fill("helena@centro.test");
  await page.getByRole("textbox", { name: "Telefone", exact: true }).fill("11999998888");
  await page.getByRole("radio", { name: /Médico/ }).check();
  await page.getByLabel("Conselho profissional").fill("CRM");
  await page.getByLabel("Número do registro").fill("12345");
  // No Brasil a região do registro é a UF, escolhida numa lista.
  await page.getByLabel("Região do registro").selectOption("SP");
  // A especialidade segue a lista do CFM.
  await page.getByLabel("Especialidade").selectOption("Gastroenterologia");
  await page.getByLabel("Duração padrão da consulta").selectOption("30");
  await page.getByRole("button", { name: "Adicionar integrante" }).click();

  await expect.poll(() => payload).toMatchObject({
    documentCountryCode: "BR",
    documentType: "CPF",
    document: "41288732090",
    name: "Dra. Helena Martins",
    email: "helena@centro.test",
    phone: "+5511999998888",
    role: "Doctor",
    isAdmin: false,
    doctorProfile: {
      specialty: "Gastroenterologia",
      defaultAppointmentDurationMinutes: 30,
    },
  });
  expect(payload).not.toHaveProperty("roles");
  await expect(page.getByRole("listitem", { name: "Dra. Helena Martins" })).toContainText(
    "Pendente",
  );
  // O convite sai junto com o cadastro; na lista ele é só o ícone de aguardando confirmação.
  await expect(
    page.getByRole("img", { name: /Convite sendo enviado para he\*\*\*@centro\.test/ }),
  ).toBeVisible();
  await expect(page.getByText(/O convite está sendo enviado para /)).toBeVisible();
});

for (const width of [1440, 390]) {
  test(`o vínculo mostra a identificação do cadastro para leitura em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await authenticate(page);
    await page.route(`**/clinics/${clinicId}/members`, (route) =>
      route.fulfill({ status: 200, json: [owner, doctor] }),
    );

    await page.goto(`/app/equipe/${doctor.userClinicId}`);

    const identity = page.getByRole("region", { name: "Identificação" });
    await expect(identity.getByLabel("Nome completo")).toHaveValue("Dra. Helena Martins");
    await expect(identity.getByLabel("País do documento")).toHaveValue("Brasil");
    await expect(identity.getByLabel("Tipo de documento")).toHaveValue("CPF");
    // Quem administra a clínica vê o documento inteiro, no formato do CPF.
    await expect(identity.getByLabel("Documento", { exact: true })).toHaveValue("529.982.247-25");
    await page.screenshot({ path: `test-results/equipe-vinculo-documento-inteiro-${width}.png` });
    await expect(identity.getByLabel("Documento", { exact: true })).not.toBeEditable();
    // Continua a ordem do cadastro: identificação, contatos, papel.
    const headings = await page.getByRole("heading", { level: 3 }).allTextContents();
    expect(headings.slice(0, 3)).toEqual(["Identificação", "Dados nesta clínica", "Papel e administração"]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
}

test("troca de médico para secretaria exige confirmação e remove o perfil", async ({
  page,
}) => {
  await authenticate(page);
  let payload: Record<string, unknown> | undefined;
  await page.route(`**/clinics/${clinicId}/members`, (route) =>
    route.fulfill({ status: 200, json: [owner, doctor] }),
  );
  await page.route(`**/clinics/${clinicId}/members/${doctor.userClinicId}`, async (route) => {
    payload = route.request().postDataJSON();
    return route.fulfill({
      status: 200,
      json: { ...doctor, ...payload, doctorProfile: null, role: "Secretary" },
    });
  });

  await page.goto("/app/equipe");
  await page.getByRole("button", { name: "Abrir perfil de Dra. Helena Martins" }).click();
  await page.getByRole("link", { name: "Editar vínculo" }).click();
  await page.getByRole("radio", { name: /Secretaria/ }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Remover dados médicos?" });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole("button", { name: "Alterar e remover" }).click();
  await expect(page.getByLabel("Especialidade")).toHaveCount(0);
  await page.getByRole("button", { name: "Salvar vínculo" }).click();

  await expect.poll(() => payload).toMatchObject({
    role: "Secretary",
    isAdmin: false,
    doctorProfile: null,
    reason: "Atualização pela gestão de equipe",
  });
});

test("falha de entrega mantém estado seguro e não expõe detalhes internos", async ({
  page,
}) => {
  await authenticate(page);
  await mockInvitationTeam(page, pendingDoctor("Failed"));

  await page.goto("/app/equipe");

  const waiting = page.getByRole("img", { name: /Aguardando confirmação/ });
  await expect(waiting).toHaveAttribute("data-tone", "warning");
  await expect(waiting).toHaveAccessibleName(/A entrega do convite para he\*\*\*@centro\.test falhou/);
  // O tooltip abre no mouse.
  await waiting.hover();
  await expect(page.getByText(/Reenvie o convite\./)).toBeVisible();
  await page.screenshot({
    path: "/private/tmp/clinicflow-team-invitation-tooltip.png",
    fullPage: true,
  });

  await page
    .getByRole("button", { name: "Abrir perfil de Dra. Helena Martins" })
    .click();
  const panel = page.getByRole("region", { name: "Falha na entrega" });
  await expect(panel).toContainText("he***@centro.test");
  await expect(panel).toContainText(/30 de agosto de 2099/);
  await expect(page.getByText("raw-invitation-secret")).toHaveCount(0);
  await expect(page.getByText("provider-internal-detail")).toHaveCount(0);
  await page.screenshot({
    path: "/private/tmp/clinicflow-team-invitation-desktop.png",
    fullPage: true,
  });
});

test("reenvia convite com falha pela lista e o perfil mostra a nova tentativa", async ({
  page,
}) => {
  await authenticate(page);
  const state = await mockInvitationTeam(page, pendingDoctor("Failed"));
  await page.goto("/app/equipe");

  await page.getByRole("button", { name: "Reenviar convite para Dra. Helena Martins" }).click();

  await expect(page.getByText("Novo convite enviado para he***@centro.test.")).toBeVisible();
  await expect(
    page.getByRole("img", { name: /Convite sendo enviado/ }),
  ).toHaveAttribute("data-tone", "neutral");
  await page
    .getByRole("button", { name: "Abrir perfil de Dra. Helena Martins" })
    .click();
  await expect(page.getByRole("region", { name: "Envio aguardando" })).toContainText(
    "Tentativa 3",
  );
  expect(state.reissueRequests).toBe(1);
});

test("cooldown usa Retry-After e impede reenvio imediato", async ({ page }) => {
  await authenticate(page);
  const state = await mockInvitationTeam(page, pendingDoctor("Sent"), {
    rateLimited: true,
  });
  await page.goto("/app/equipe");

  await page.getByRole("button", { name: "Reenviar convite" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "Aguarde 12 segundos antes de reenviar.",
  );
  await expect(
    page.getByRole("button", { name: "Reenviar convite para Dra. Helena Martins em 12s" }),
  ).toBeDisabled();
  expect(state.reissueRequests).toBe(1);
});

test("cancelamento exige confirmação e preserva vínculo pendente", async ({
  page,
}) => {
  await authenticate(page);
  const state = await mockInvitationTeam(page, pendingDoctor("Sent"));
  await page.goto("/app/equipe");
  // Cancelar fica só no perfil.
  await expect(page.getByRole("button", { name: "Cancelar convite" })).toHaveCount(0);
  await page
    .getByRole("button", { name: "Abrir perfil de Dra. Helena Martins" })
    .click();

  await page.getByRole("button", { name: "Cancelar convite" }).click();
  const confirmation = page.getByRole("alertdialog", {
    name: "Cancelar convite de Dra. Helena Martins?",
  });
  await expect(confirmation).toContainText("vínculo continuará pendente");
  expect(state.cancelRequests).toBe(0);
  await confirmation
    .getByRole("button", { name: "Confirmar cancelamento" })
    .click();

  await expect(page.getByText("Convite cancelado.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Convite cancelado" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancelar convite" })).toHaveCount(0);
  expect(state.cancelRequests).toBe(1);
});

test("alterar e-mail pendente invalida o convite e exige reenvio explícito", async ({
  page,
}) => {
  await authenticate(page);
  const state = await mockInvitationTeam(page, pendingDoctor("Sent"));
  await page.goto("/app/equipe");
  await page
    .getByRole("button", { name: "Abrir perfil de Dra. Helena Martins" })
    .click();

  await expect(page.getByText(/o convite atual será invalidado/i)).toBeVisible();
  await page.getByRole("link", { name: "Editar vínculo" }).click();
  await page.getByLabel("E-mail na clínica").fill("novo@centro.test");
  await page.getByRole("button", { name: "Salvar vínculo" }).click();

  await expect(page.getByText("Vínculo atualizado.")).toBeVisible();
  // O editor ocupa a tela sozinho; depois de salvar, o menu volta à lista sem pedir confirmação.
  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Equipe" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("img", { name: /O convite foi cancelado/ }),
  ).toHaveAttribute("data-tone", "warning");
  expect(state.updateRequests).toBe(1);
  expect(state.reissueRequests).toBe(0);
  await page.getByRole("button", { name: "Reenviar convite" }).click();
  await expect(page.getByText("Novo convite enviado para he***@centro.test.")).toBeVisible();
  expect(state.reissueRequests).toBe(1);
});

test("controles de convite permanecem íntegros no mobile", async ({ page }) => {
  await authenticate(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await mockInvitationTeam(page, pendingDoctor("Failed"));
  await page.goto("/app/equipe");

  // A linha inteira abre o perfil; o alvo de toque é a linha, não só o nome.
  for (const action of [
    page.getByRole("button", { name: "Reenviar convite" }),
    page.getByRole("listitem", { name: "Dra. Helena Martins" }),
  ]) {
    await expect(action).toBeVisible();
    expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await page.screenshot({
    path: "/private/tmp/clinicflow-team-invitation-mobile.png",
    fullPage: true,
  });

  await page
    .getByRole("button", { name: "Abrir perfil de Dra. Helena Martins" })
    .click();
  for (const action of [
    page.getByRole("button", { name: "Reenviar convite" }),
    page.getByRole("button", { name: "Cancelar convite" }),
  ]) {
    await expect(action).toBeVisible();
    expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
});

test("reenvio pode ser concluído somente com teclado", async ({ page }) => {
  await authenticate(page);
  const state = await mockInvitationTeam(page, pendingDoctor("Failed"));
  await page.goto("/app/equipe");

  const reissue = page.getByRole("button", { name: "Reenviar convite" });
  await reissue.focus();
  await expect(reissue).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByText("Novo convite enviado para he***@centro.test.")).toBeVisible();
  await expect(page.getByRole("img", { name: /Convite sendo enviado/ })).toBeVisible();
  expect(state.reissueRequests).toBe(1);
});

test("cadastro mostra só o formulário e o menu Equipe confirma antes de descartar", async ({
  page,
}) => {
  await authenticate(page);
  await mockInvitationTeam(page, pendingDoctor("Sent"));
  await page.goto("/app/equipe");
  const teamLink = page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Equipe" });
  const createMember = page.getByRole("button", { name: "Novo integrante" });
  const directory = page.getByRole("region", { name: "Lista de equipe" });

  await createMember.click();
  await expect(page.getByRole("heading", { level: 1, name: "Novo integrante" })).toBeVisible();
  await expect(createMember).toHaveCount(0);
  await expect(directory).toHaveCount(0);

  // Sem nada preenchido, o menu devolve a listagem direto.
  await teamLink.click();
  await expect(directory).toBeVisible();

  await createMember.click();
  await page.getByLabel("Nome completo").fill("Joana Ribeiro");
  await teamLink.click();
  const dialog = page.getByRole("dialog", { name: "Descartar alterações?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Continuar editando" }).click();
  await expect(page.getByLabel("Nome completo")).toHaveValue("Joana Ribeiro");

  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await dialog.getByRole("button", { name: "Descartar alterações" }).click();
  await expect(directory).toBeVisible();
  await expect(page).toHaveURL("/app/equipe");
});
