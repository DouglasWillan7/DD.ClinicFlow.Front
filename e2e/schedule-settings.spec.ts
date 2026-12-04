import { expect, test } from "@playwright/test";

const clinicId = "22222222-2222-2222-2222-222222222222";
const doctorId = "33333333-3333-3333-3333-333333333333";
const session = {
  userId: doctorId,
  name: "Dra. Helena Costa",
  email: "helena@clinicavital.com.br",
  phone: "+5511988887777",
  clinicId,
  clinicName: "Clínica Vital",
  userClinicId: "uc-doctor-1",
  clinicRole: "Doctor",
  isAdmin: false,
  roles: ["Doctor"],
  availableClinics: [{
    userClinicId: "uc-doctor-1",
    clinicId,
    clinicName: "Clínica Vital",
    role: "Doctor",
    isAdmin: false,
  }],
  tokens: {
    accessToken: "visual-test-token",
    refreshToken: "visual-test-refresh",
    accessTokenExpiresAtUtc: "2030-08-25T12:00:00Z",
  },
};

test("o link antigo de disponibilidade leva o médico à aba de Meu perfil, também no celular", async ({ page }) => {
  let savedBody: Record<string, unknown> | undefined;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((value) => {
    window.localStorage.setItem("clinicflow.session", JSON.stringify(value));
  }, session);
  await page.route("http://localhost:5094/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/users/me") {
      await route.fulfill({
        json: {
          userId: doctorId,
          email: session.email,
          phone: session.phone,
          name: session.name,
          role: "Doctor",
          isAdmin: false,
          medicalLicense: "12345",
          medicalLicenseState: "SP",
          specialty: "Gastroenterologia",
        },
      });
      return;
    }
    if (path === "/clinics/current") {
      await route.fulfill({
        json: {
          id: clinicId,
          name: "Clínica Vital",
          timeZoneId: "America/Sao_Paulo",
          phone: "+551130000000",
          address: "Rua das Flores, 100",
          plan: "Clinic",
          subscriptionStatus: "Active",
          maxDoctors: 10,
          createdAtUtc: "2026-08-01T12:00:00Z",
        },
      });
      return;
    }
    if (path === `/doctors/${doctorId}/schedule`) {
      if (request.method() === "PUT") {
        savedBody = request.postDataJSON();
        const body = savedBody as {
          defaultAppointmentDurationMinutes: number;
          intervals: Array<Record<string, string>>;
        };
        await route.fulfill({
          json: {
            doctorUserId: doctorId,
            slotDurationMinutes: body.defaultAppointmentDurationMinutes,
            intervals: body.intervals.map((interval, index) => ({
              id: `saved-${index}`,
              ...interval,
            })),
            blocks: [],
          },
        });
        return;
      }
      await route.fulfill({
        json: {
          doctorUserId: doctorId,
          slotDurationMinutes: 30,
          intervals: [{
            id: "monday-morning",
            dayOfWeek: "Monday",
            startLocal: "08:00:00",
            endLocal: "12:00:00",
          }],
          blocks: [],
        },
      });
      return;
    }
    await route.fulfill({ status: 404, json: { title: `Rota não simulada: ${path}` } });
  });

  // "Primeiros passos" ainda recebe este caminho da API.
  await page.goto("/app/configuracoes/agenda");

  await expect(page).toHaveURL(/\/app\/configuracoes\/perfil\/disponibilidade$/);
  await expect(page.getByRole("heading", { name: "Disponibilidade de atendimento" })).toBeVisible();
  await expect(page.getByLabel("Segunda-feira, período 1, início")).toHaveValue("08:00");
  await page.getByLabel("Terça-feira").check();
  await page.getByRole("button", { name: "Salvar disponibilidade" }).click();

  await expect(page.getByText("Disponibilidade atualizada.")).toBeVisible();
  expect(savedBody).toEqual({
    defaultAppointmentDurationMinutes: 30,
    intervals: [
      { dayOfWeek: "Monday", startLocal: "08:00", endLocal: "12:00" },
      { dayOfWeek: "Tuesday", startLocal: "08:00", endLocal: "12:00" },
    ],
  });
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await page.screenshot({
    path: "/private/tmp/clinicflow-schedule-settings-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  const rail = page.getByRole("navigation", { name: "Navegação principal" });
  await expect(rail).toBeVisible();
  // A disponibilidade não tem item próprio no menu lateral.
  await expect(rail.getByRole("link", { name: "Disponibilidade" })).toHaveCount(0);
  await page.screenshot({
    path: "/private/tmp/clinicflow-schedule-settings-desktop.png",
    fullPage: true,
  });
});

test("médico edita a própria disponibilidade na aba de Meu perfil", async ({ page }) => {
  let savedBody: Record<string, unknown> | undefined;
  await page.addInitScript((value) => {
    window.localStorage.setItem("clinicflow.session", JSON.stringify(value));
  }, session);
  await page.route("http://localhost:5094/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/users/me") {
      await route.fulfill({
        json: {
          userId: doctorId,
          email: session.email,
          phone: session.phone,
          name: session.name,
          role: "Doctor",
          isAdmin: false,
          medicalLicense: "12345",
          medicalLicenseState: "SP",
          specialty: "Gastroenterologia",
        },
      });
      return;
    }
    if (path === "/clinics/current") {
      await route.fulfill({
        json: { id: clinicId, name: "Clínica Vital", timeZoneId: "America/Sao_Paulo" },
      });
      return;
    }
    if (path === `/doctors/${doctorId}/schedule`) {
      if (request.method() === "PUT") savedBody = request.postDataJSON();
      await route.fulfill({
        json: {
          doctorUserId: doctorId,
          slotDurationMinutes: 30,
          intervals: [
            {
              id: "monday-morning",
              dayOfWeek: "Monday",
              startLocal: "08:00:00",
              endLocal: "12:00:00",
            },
            ...(savedBody
              ? [{ id: "tuesday", dayOfWeek: "Tuesday", startLocal: "08:00:00", endLocal: "12:00:00" }]
              : []),
          ],
          blocks: [],
        },
      });
      return;
    }
    await route.fulfill({ status: 404, json: { title: `Rota não simulada: ${path}` } });
  });

  await page.goto("/app/configuracoes/perfil");

  // Mesmo cabeçalho do perfil em Equipe: o nome é o título e as abas ficam no cartão.
  await expect(page.getByRole("heading", { level: 1, name: session.name })).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Seções do perfil" });
  await expect(tabs.getByRole("link", { name: "Visão geral" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await tabs.getByRole("link", { name: "Disponibilidade" }).click();
  await expect(page).toHaveURL(/\/app\/configuracoes\/perfil\/disponibilidade$/);
  // O cabeçalho da tela não muda ao trocar de aba.
  await expect(page.getByRole("heading", { level: 1, name: session.name })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Disponibilidade de atendimento" }),
  ).toBeVisible();
  await expect(page.getByLabel("Segunda-feira, período 1, início")).toHaveValue("08:00");
  await page.getByLabel("Terça-feira").check();
  await page.screenshot({
    path: "/private/tmp/clinicflow-profile-availability-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Salvar disponibilidade" }).click();

  await expect(page.getByText("Disponibilidade atualizada.")).toBeVisible();
  expect(savedBody).toEqual({
    defaultAppointmentDurationMinutes: 30,
    intervals: [
      { dayOfWeek: "Monday", startLocal: "08:00", endLocal: "12:00" },
      { dayOfWeek: "Tuesday", startLocal: "08:00", endLocal: "12:00" },
    ],
  });

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await page.screenshot({
    path: "/private/tmp/clinicflow-profile-availability-mobile.png",
    fullPage: true,
  });
});

test("médico registra as férias pela aba Disponibilidade e libera o período", async ({ page }) => {
  const blocks: Array<{
    id: string;
    date: string;
    startLocal: string | null;
    endLocal: string | null;
    reason: string | null;
  }> = [
    { id: "seminario", date: "2026-09-03", startLocal: "14:00:00", endLocal: "18:00:00", reason: "Seminário" },
  ];
  let rangeBody: unknown;
  let rangeRemoval: string | undefined;
  await page.clock.setFixedTime(new Date("2026-08-25T12:00:00Z"));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript((value) => {
    window.localStorage.setItem("clinicflow.session", JSON.stringify(value));
  }, session);
  await page.route("http://localhost:5094/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/users/me") {
      await route.fulfill({
        json: {
          userId: doctorId,
          email: session.email,
          phone: session.phone,
          name: session.name,
          role: "Doctor",
          isAdmin: false,
          medicalLicense: "12345",
          medicalLicenseState: "SP",
          specialty: "Gastroenterologia",
        },
      });
      return;
    }
    if (path === "/clinics/current") {
      await route.fulfill({
        json: { id: clinicId, name: "Clínica Vital", timeZoneId: "America/Sao_Paulo" },
      });
      return;
    }
    if (path === "/appointments") {
      await route.fulfill({
        json: [{
          id: "55555555-5555-5555-5555-555555555555",
          patientId: "66666666-6666-6666-6666-666666666666",
          patientName: "Marina Oliveira",
          doctorUserId: doctorId,
          startUtc: "2026-09-09T12:00:00Z",
          endUtc: "2026-09-09T12:30:00Z",
          type: "InPerson",
          status: "Confirmed",
          notes: null,
          createdAtUtc: "2026-08-01T12:00:00Z",
        }],
      });
      return;
    }
    if (path === `/doctors/${doctorId}/schedule`) {
      await route.fulfill({
        json: {
          doctorUserId: doctorId,
          slotDurationMinutes: 30,
          intervals: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].flatMap((dayOfWeek) => [
            { id: `${dayOfWeek}-m`, dayOfWeek, startLocal: "08:00:00", endLocal: "12:00:00" },
            { id: `${dayOfWeek}-t`, dayOfWeek, startLocal: "14:00:00", endLocal: "18:00:00" },
          ]),
          blocks: [...blocks],
        },
      });
      return;
    }
    if (path === `/doctors/${doctorId}/schedule/blocks/range` && request.method() === "POST") {
      const body = request.postDataJSON() as { fromDate: string; untilDate: string; reason: string | null };
      rangeBody = body;
      const created: typeof blocks = [];
      const last = Date.parse(`${body.untilDate}T00:00:00Z`);
      for (let time = Date.parse(`${body.fromDate}T00:00:00Z`); time <= last; time += 86_400_000) {
        const date = new Date(time).toISOString().slice(0, 10);
        created.push({ id: `ferias-${date}`, date, startLocal: null, endLocal: null, reason: body.reason });
      }
      blocks.push(...created);
      await route.fulfill({ json: { blocks: created, skippedDates: [] } });
      return;
    }
    if (path === `/doctors/${doctorId}/schedule/blocks/range` && request.method() === "DELETE") {
      const from = url.searchParams.get("from") ?? "";
      const to = url.searchParams.get("to") ?? "";
      rangeRemoval = `${from}..${to}`;
      const kept = blocks.filter((block) => block.startLocal || block.date < from || block.date > to);
      blocks.length = 0;
      blocks.push(...kept);
      await route.fulfill({ status: 204 });
      return;
    }
    await route.fulfill({ status: 404, json: { title: `Rota não simulada: ${path}` } });
  });

  await page.goto("/app/configuracoes/perfil/disponibilidade");

  const absences = page.locator("section", {
    has: page.getByRole("heading", { name: "Ausências" }),
  });
  await expect(absences.getByText("03/09 · 14:00–18:00")).toBeVisible();
  await absences.getByRole("button", { name: "Bloquear" }).click();
  // Terça, 25/08/2026: o dia sugerido é o próprio dia, que tem atendimento. O título do
  // popover acompanha o campo "Dia", por isso o seletor não fixa a data.
  await expect(page.getByRole("dialog", { name: "Bloquear 25/08/2026" })).toBeVisible();
  const popover = page.getByRole("dialog", { name: /^Bloquear/ });
  await popover.getByLabel("Dia", { exact: true }).fill("2026-09-07");
  await expect(popover).toHaveAccessibleName("Bloquear 07/09/2026");
  await popover.getByLabel("Até (opcional)").fill("2026-09-18");
  await popover.getByLabel("Motivo (opcional)").fill("Férias");
  await expect(
    popover.getByText("1 consulta marcada neste período continua na agenda. Remarque ou cancele com o paciente."),
  ).toBeVisible();
  await page.screenshot({
    path: "/private/tmp/clinicflow-availability-absences-popover.png",
    fullPage: true,
  });
  await popover.getByRole("button", { name: "Bloquear 12 dias" }).click();

  expect(rangeBody).toEqual({ fromDate: "2026-09-07", untilDate: "2026-09-18", reason: "Férias" });
  await expect(popover).toHaveCount(0);
  await expect(absences.getByText("07/09–18/09 · Dia inteiro")).toBeVisible();
  await expect(
    absences.getByRole("link", { name: "Ver na Agenda: De 07/09 a 18/09, dia inteiro, Férias" }),
  ).toHaveAttribute("href", `/app/agenda?date=2026-09-07&doctorId=${doctorId}`);
  await page.screenshot({
    path: "/private/tmp/clinicflow-availability-absences-desktop.png",
    fullPage: true,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await page.screenshot({
    path: "/private/tmp/clinicflow-availability-absences-mobile.png",
    fullPage: true,
  });

  await absences
    .getByRole("button", { name: "Liberar ausência: De 07/09 a 18/09, dia inteiro, Férias" })
    .click();
  await expect.poll(() => rangeRemoval).toBe("2026-09-07..2026-09-18");
  await expect(absences.getByText("07/09–18/09 · Dia inteiro")).toHaveCount(0);
  await expect(absences.getByText("03/09 · 14:00–18:00")).toBeVisible();
});
