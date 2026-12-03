import { expect, test, type Page } from "@playwright/test";

const clinicId = "22222222-2222-2222-2222-222222222222";
const helena = "33333333-3333-3333-3333-333333333333";
const rafael = "44444444-4444-4444-4444-444444444444";
const now = new Date("2026-07-28T15:00:00Z"); // 12:00 em São Paulo

const members = [
  { userClinicId: "uc-doctor-1", userId: helena, displayName: "Dra. Helena Costa", role: "Doctor", isAdmin: false, specialty: "Cardiologia", defaultAppointmentDurationMinutes: 30 },
  { userClinicId: "uc-doctor-2", userId: rafael, displayName: "Dr. Rafael Lima", role: "Doctor", isAdmin: false, specialty: "Clínica geral", defaultAppointmentDurationMinutes: 30 },
];

const withHelena = {
  id: "55555555-5555-4555-8555-555555555555",
  patientId: "66666666-6666-4666-8666-666666666666",
  patientName: "Marina Oliveira",
  doctorUserId: helena,
  startUtc: "2026-07-28T14:30:00Z",
  endUtc: "2026-07-28T15:00:00Z",
  status: "InProgress",
  type: "InPerson",
  createdAtUtc: "2026-07-20T12:00:00Z",
  actualStartUtc: "2026-07-28T14:47:26Z",
};

const withRafael = {
  ...withHelena,
  id: "77777777-7777-4777-8777-777777777777",
  patientId: "88888888-8888-4888-8888-888888888888",
  patientName: "Paulo Mendes",
  doctorUserId: rafael,
  type: "Teleconsultation",
  actualStartUtc: "2026-07-28T14:12:00Z",
};

/** Aberto na véspera e esquecido: mais de três horas sem finalizar. */
const forgotten = {
  ...withHelena,
  id: "99999999-9999-4999-8999-999999999999",
  patientName: "Carlos Souza",
  startUtc: "2026-07-27T19:30:00Z",
  endUtc: "2026-07-27T20:00:00Z",
  actualStartUtc: "2026-07-27T19:40:00Z",
};

async function mockClinic(page: Page, role: "Doctor" | "Nurse", inProgress: unknown[]) {
  const session = {
    userId: role === "Doctor" ? helena : "11111111-1111-1111-1111-111111111111",
    email: "equipe@clinicavital.com.br",
    clinicId,
    clinicName: "Clínica Vital",
    userClinicId: role === "Doctor" ? "uc-doctor-1" : "uc-nurse",
    clinicRole: role,
    isAdmin: false,
    roles: [role],
    name: role === "Doctor" ? "Dra. Helena Costa" : "Bruna Reis",
    availableClinics: [{ userClinicId: "uc", clinicId, clinicName: "Clínica Vital", role, isAdmin: false }],
    tokens: {
      accessToken: "visual-test-token",
      refreshToken: "visual-test-refresh",
      accessTokenExpiresAtUtc: "2030-07-28T12:00:00Z",
    },
  };
  await page.clock.setFixedTime(now);
  await page.addInitScript((value) => {
    window.sessionStorage.setItem("clinicflow.session", JSON.stringify(value));
  }, session);
  await page.route("http://localhost:5094/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith("/hubs/")) return route.fulfill({ status: 404 });
    if (pathname === "/appointments/in-progress") return route.fulfill({ json: inProgress });
    if (pathname === "/clinics/current") {
      return route.fulfill({ json: { id: clinicId, name: "Clínica Vital", timeZoneId: "America/Sao_Paulo", plan: "Clinic" } });
    }
    if (pathname === `/clinics/${clinicId}/members/summary`) return route.fulfill({ json: members });
    if (pathname === `/appointments/${withHelena.id}`) return route.fulfill({ json: { ...withHelena, notes: null } });
    if (pathname === `/consultations/${withHelena.id}/transcription`) {
      return route.fulfill({ json: { session: null, segments: [] } });
    }
    if (pathname === `/consultations/${withHelena.id}/record`) {
      return route.fulfill({
        json: {
          appointmentId: withHelena.id,
          manualText: "",
          manualTextUpdatedAtUtc: null,
          notes: [],
          capabilities: { canEditRecord: true, canAddNotes: true },
        },
      });
    }
    if (pathname === "/consultations/transcription-availability") return route.fulfill({ json: { available: true } });
    if (pathname === `/consultations/${withHelena.id}/important-points`) {
      return route.fulfill({
        json: { sessionId: null, processingStatus: "Available", waitingForSpeakerCount: 0, updatedAtUtc: null, points: [] },
      });
    }
    if (pathname.endsWith("/availability")) {
      return route.fulfill({
        json: { doctorUserId: pathname.split("/")[2], timeZoneId: "America/Sao_Paulo", slotDurationMinutes: 30, days: [] },
      });
    }
    return route.fulfill({ json: [] });
  });
}

const fitsInWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("o médico volta ao atendimento aberto pela barra superior, de qualquer tela", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockClinic(page, "Doctor", [withHelena]);
  await page.goto("/app/agenda");

  const back = page.getByRole("banner").getByRole("link", { name: /Marina Oliveira/ });
  await expect(back).toContainText("Em atendimento · 12:34");
  await expect(back).toContainText("Voltar ao atendimento");

  await back.click();

  await expect(page).toHaveURL(new RegExp(`/app/consultas/${withHelena.id}$`));
  await expect(page.getByRole("heading", { name: "Registro do atendimento" })).toBeVisible();
  // Na tela do atendimento o contador já está no cabeçalho; sobra só o link do paciente na trilha.
  await expect(back).toHaveCount(0);
});

test("o indicador do médico cabe no tablet e no celular com alvo de toque de 44px", async ({ page }) => {
  await mockClinic(page, "Doctor", [withHelena]);
  for (const [width, height] of [[1024, 800], [960, 800], [700, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/app/agenda");
    const back = page.getByRole("banner").getByRole("link", { name: /Marina Oliveira/ });
    await expect(back).toBeVisible();
    const box = (await back.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(await fitsInWidth(page)).toBe(true);
  }
});

test("atendimento esquecido aberto aparece como aviso e, com dois abertos, o médico escolhe", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockClinic(page, "Doctor", [forgotten, withHelena]);
  await page.goto("/app/agenda");

  const trigger = page.getByRole("button", { name: /2 atendimentos em andamento/ });
  await expect(trigger).toContainText("Um deles aberto desde ontem, 16:40");
  await trigger.click();

  const menu = page.getByRole("group", { name: "Voltar ao atendimento" });
  await expect(menu.getByRole("link")).toHaveCount(2);
  await expect(menu.getByRole("link", { name: /Carlos Souza/ })).toContainText("Aberto desde ontem, 16:40");

  await menu.getByRole("link", { name: /Marina Oliveira/ }).click();
  await expect(page).toHaveURL(new RegExp(`/app/consultas/${withHelena.id}$`));
});

test("a enfermagem vê quem está atendendo e abre a agenda do médico", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockClinic(page, "Nurse", [withRafael, withHelena]);
  await page.goto("/app/agenda");

  const trigger = page.getByRole("button", { name: "2 médicos em atendimento" });
  await trigger.click();

  const menu = page.getByRole("group", { name: "Em atendimento agora" });
  const rafaelEntry = menu.getByRole("link", { name: /Dr\. Rafael Lima/ });
  await expect(rafaelEntry).toContainText("com Paulo Mendes");
  await expect(rafaelEntry).toContainText("há 48 min");
  await expect(menu.getByRole("link", { name: /Dra\. Helena Costa/ })).toContainText("com Marina Oliveira");

  await rafaelEntry.click();

  await expect(page).toHaveURL(new RegExp(`doctorId=${rafael}`));
  await expect(menu).toHaveCount(0);
});

test("o indicador da equipe cabe no celular e diz quando ninguém está atendendo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockClinic(page, "Nurse", []);
  await page.goto("/app/agenda");

  const trigger = page.getByRole("button", { name: "Ninguém em atendimento" });
  await expect(trigger).toBeVisible();
  const box = (await trigger.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(await fitsInWidth(page)).toBe(true);

  await trigger.click();
  await expect(page.getByText("Nenhum médico em atendimento agora.")).toBeVisible();
  expect(await fitsInWidth(page)).toBe(true);
});
