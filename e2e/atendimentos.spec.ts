import { expect, test, type Page } from "@playwright/test";

const session = {
  userId: "11111111-1111-1111-1111-111111111111",
  email: "rafael@clinicavital.com.br",
  phone: "+5511988887777",
  clinicId: "22222222-2222-2222-2222-222222222222",
  clinicName: "Clínica Vital",
  userClinicId: "uc-doctor",
  clinicRole: "Doctor",
  isAdmin: true,
  roles: ["Admin", "Doctor"],
  name: "Rafael Monteiro",
  availableClinics: [{
    userClinicId: "uc-doctor",
    clinicId: "22222222-2222-2222-2222-222222222222",
    clinicName: "Clínica Vital",
    role: "Doctor",
    isAdmin: true,
  }],
  tokens: {
    accessToken: "visual-test-token",
    refreshToken: "visual-test-refresh",
    accessTokenExpiresAtUtc: "2030-07-28T12:00:00Z",
  },
};

const patientId = "60000000-0000-4000-8000-000000000001";
const todayId = "70000000-0000-4000-8000-000000000001";
const awaitingId = "70000000-0000-4000-8000-000000000002";
const completedId = "70000000-0000-4000-8000-000000000003";
const colleagueId = "70000000-0000-4000-8000-000000000004";
const noShowId = "70000000-0000-4000-8000-000000000005";

// Paciente, médicos e registros fictícios.
const patient = {
  id: patientId,
  documentCountryCode: "BR",
  documentType: "CPF",
  document: "41288755601",
  name: "Helena Duarte Prado",
  phone: "+5511900000142",
  email: null,
  medicalRecordNumber: 10001,
  bloodType: null,
  birthDate: "1979-03-12",
  notes: null,
  isActive: true,
  createdAtUtc: "2025-01-01T12:00:00Z",
};

function consultation(overrides: Record<string, unknown>) {
  return {
    patientId,
    doctorUserId: session.userId,
    doctorName: "Dr. Rafael Monteiro",
    isOwn: true,
    type: "InPerson",
    healthcarePlanName: null,
    schedulingNotes: null,
    checkInAtUtc: null,
    actualStartUtc: null,
    actualEndUtc: null,
    hasTranscript: false,
    hasManualRecord: false,
    savedPointsCount: 0,
    notesCount: 0,
    ...overrides,
  };
}

const consultations = [
  consultation({
    appointmentId: todayId,
    status: "Confirmed",
    startUtc: "2026-11-30T17:30:00Z",
    endUtc: "2026-11-30T18:00:00Z",
    checkInAtUtc: "2026-11-30T17:18:00Z",
    schedulingNotes: "Retorno para avaliar o ajuste da losartana. Trazer o diário de pressão.",
  }),
  consultation({
    appointmentId: awaitingId,
    status: "AwaitingPatientAction",
    type: "Teleconsultation",
    startUtc: "2026-12-15T12:00:00Z",
    endUtc: "2026-12-15T12:30:00Z",
  }),
  consultation({
    appointmentId: completedId,
    status: "Completed",
    startUtc: "2026-11-03T13:00:00Z",
    endUtc: "2026-11-03T13:30:00Z",
    actualStartUtc: "2026-11-03T13:04:00Z",
    actualEndUtc: "2026-11-03T13:37:00Z",
    hasTranscript: true,
    hasManualRecord: true,
    savedPointsCount: 8,
    notesCount: 3,
  }),
  consultation({
    appointmentId: colleagueId,
    doctorUserId: "33333333-3333-3333-3333-333333333333",
    doctorName: "Dra. Camila Arantes",
    isOwn: false,
    status: "Completed",
    type: "Teleconsultation",
    startUtc: "2026-10-14T19:00:00Z",
    endUtc: "2026-10-14T19:30:00Z",
    actualStartUtc: "2026-10-14T19:02:00Z",
    actualEndUtc: "2026-10-14T19:21:00Z",
    hasManualRecord: true,
    notesCount: 1,
  }),
  consultation({
    appointmentId: noShowId,
    status: "NoShow",
    startUtc: "2025-09-22T14:00:00Z",
    endUtc: "2025-09-22T14:30:00Z",
  }),
];

const record = {
  appointmentId: completedId,
  manualText:
    "PA no consultório 146x92 mmHg, FC 76 bpm, peso 71,4 kg.\nRefere tontura ao levantar duas vezes na última semana, sem síncope. Mantém losartana 50 mg pela manhã, com boa adesão.\nAusculta cardíaca e pulmonar sem alterações.",
  manualTextUpdatedAtUtc: "2026-11-03T13:30:00Z",
  notes: [
    {
      id: "n1", authorUserId: session.userId, visibility: "Public", addedAfterCompletion: false,
      text: "Reavaliar em 4 semanas com o diário de pressão.",
      createdAtUtc: "2026-11-03T13:22:00Z", updatedAtUtc: null, canEdit: false,
    },
    {
      id: "n2", authorUserId: session.userId, visibility: "Private", addedAfterCompletion: false,
      text: "Contou que o gasto com remédio pesa no orçamento.",
      createdAtUtc: "2026-11-03T13:31:00Z", updatedAtUtc: null, canEdit: false,
    },
    {
      id: "n3", authorUserId: session.userId, visibility: "Public", addedAfterCompletion: true,
      text: "Laboratório enviou potássio 4,4 mEq/L e creatinina 0,8 mg/dL.",
      createdAtUtc: "2026-11-05T11:12:00Z", updatedAtUtc: null, canEdit: false,
    },
  ],
  capabilities: { canEditRecord: false, canAddNotes: true },
};

function segment(sequence: number, speakerRole: string, startTimeMs: number, text: string) {
  return {
    id: `s${sequence}`, sequence, providerStreamNumber: 1, providerSpeakerTag: speakerRole === "Doctor" ? 0 : 1,
    speakerRole, startTimeMs, endTimeMs: startTimeMs + 4_000, text,
  };
}

const transcript = {
  session: null,
  segments: [
    segment(1, "Doctor", 8_000, "Dona Helena, como a senhora passou desde a última consulta?"),
    segment(2, "Patient", 14_000, "Passei bem, doutor. Só fiquei tonta umas duas vezes nessa semana."),
    segment(3, "Doctor", 62_000, "E a pressão em casa, a senhora continuou medindo?"),
    segment(4, "Patient", 69_000, "Medi quase todo dia. De manhã fica boa, mas à noite sobe."),
  ],
};

function point(id: string, category: string, displayText: string) {
  return {
    id, category, generatedText: displayText, reviewedText: null, displayText, status: "Saved",
    version: 2, firstEvidenceStartTimeMs: 9_000, evidence: [],
  };
}

const points = {
  sessionId: "session",
  processingStatus: "Available",
  waitingForSpeakerCount: 0,
  updatedAtUtc: null,
  // Na ordem da conversa: temas repetidos e espalhados, como a extração devolve.
  points: [
    point("p1", "Symptom", "Tontura ao levantar, duas vezes na semana, sem síncope"),
    point("p5", "Habit", "Caminhada de 30 minutos, 3 vezes por semana"),
    point("p2", "Medication", "Losartana 50 mg passa a ser tomada de 12 em 12 horas"),
    point("p4", "Guidance", "Reduzir sal e manter a caminhada"),
    point("p6", "Medication", "Usa dipirona quando tem dor de cabeça"),
    point("p0", "Alert", "Pai com infarto aos 58 anos"),
    point("p3", "Conduct", "Diário de pressão por 3 semanas, manhã e noite"),
    point("p7", "Habit", "Dorme cerca de 6 horas por noite"),
  ],
};

async function mockAtendimentos(page: Page) {
  // 12h em São Paulo do dia da consulta confirmada.
  await page.clock.setFixedTime(new Date("2026-11-30T15:00:00Z"));
  await page.addInitScript((value) => {
    window.sessionStorage.setItem("clinicflow.session", JSON.stringify(value));
  }, session);

  await page.route("http://localhost:5094/**", async (route) => {
    const url = new URL(route.request().url());
    let body: unknown = [];
    if (url.pathname === "/clinics/current") {
      body = {
        id: session.clinicId, name: "Clínica Vital", timeZoneId: "America/Sao_Paulo", phone: null,
        address: null, plan: "Clinic", subscriptionStatus: "Active", maxDoctors: null,
        createdAtUtc: "2026-07-01T12:00:00Z",
      };
    } else if (url.pathname === `/patients/${patientId}`) {
      body = patient;
    } else if (url.pathname === "/patients") {
      body = [patient];
    } else if (url.pathname === `/consultations/patients/${patientId}`) {
      body = { items: consultations };
    } else if (url.pathname === `/consultations/${completedId}/record`) {
      body = record;
    } else if (url.pathname === `/consultations/${completedId}/transcription`) {
      body = transcript;
    } else if (url.pathname === `/consultations/${completedId}/important-points`) {
      body = points;
    } else if (url.pathname === "/users/me") {
      body = {
        userId: session.userId, email: session.email, phone: session.phone, name: session.name,
        role: session.clinicRole, isAdmin: session.isAdmin, medicalLicense: null,
        medicalLicenseState: null, specialty: null,
      };
    }
    return route.fulfill({ status: 200, json: body });
  });
}

test("abre na consulta de hoje e lê o atendimento anterior pelas abas", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mockAtendimentos(page);
  await page.goto(`/app/pacientes/${patientId}/atendimentos`);

  // Sem escolher nada, a consulta de hoje já vem aberta com a ação no cabeçalho.
  const today = page.getByRole("region", { name: "Hoje · 14:30" });
  await expect(today.getByText("Pronta para atender")).toBeVisible();
  await expect(today.getByRole("button", { name: "Iniciar atendimento" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/atendimentos$`));

  // A linha diz o que ficou registrado sem abrir o atendimento.
  const row = page.getByRole("button", { name: /03\/11\/2026 · 10:00/ });
  await expect(row).toContainText("Transcrição");
  await expect(row).toContainText("8 pontos");
  await expect(row).toContainText("3 notas");
  // Consulta de outro ano mostra o ano no bloco de data.
  await expect(page.getByRole("button", { name: /22\/09\/2025/ })).toContainText("set/25");
  await page.screenshot({ path: "test-results/atendimentos-hoje-1440.png", fullPage: true });

  await row.click();
  const detail = page.getByRole("region", { name: "03/11/2026 · 10:00" });
  await expect(detail.getByText("Presencial · 30 min · Dr. Rafael Monteiro · Particular")).toBeVisible();
  const summary = detail.getByRole("tabpanel", { name: "Resumo" });
  // Cada tema aparece uma vez, na ordem de leitura, com os pontos dele embaixo.
  const themes = summary.locator("ul > li > div > strong");
  await expect(themes).toHaveText(["Alerta", "Sintoma", "Medicação", "Conduta", "Hábito", "Orientação"]);
  await expect(summary.getByRole("list", { name: "Medicação" }).getByRole("listitem")).toHaveText([
    "Losartana 50 mg passa a ser tomada de 12 em 12 horas",
    "Usa dipirona quando tem dor de cabeça",
  ]);
  await expect(summary.getByText("PA no consultório 146x92 mmHg, FC 76 bpm, peso 71,4 kg.")).toBeVisible();
  await expect(summary.getByText("Laboratório enviou potássio 4,4 mEq/L e creatinina 0,8 mg/dL.")).toBeVisible();
  await page.screenshot({ path: "test-results/atendimentos-resumo-1440.png", fullPage: true });

  await summary.getByRole("button", { name: "Ler evolução completa" }).click();
  await expect(detail.getByRole("tabpanel", { name: "Evolução" })).toContainText("Ausculta cardíaca e pulmonar");

  await detail.getByRole("tab", { name: "Transcrição" }).click();
  await expect(detail.getByRole("region", { name: "Transcrição do atendimento" })).toContainText("à noite sobe");

  await detail.getByRole("tab", { name: /Notas/ }).click();
  await expect(detail.getByRole("list", { name: "Notas do atendimento" }).getByRole("listitem")).toHaveCount(3);
  await expect(detail.getByRole("button", { name: "Adicionar nota" })).toBeVisible();
});

test("no celular abre na lista, cabe em 390px e as abas têm 44px de toque", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAtendimentos(page);
  await page.goto(`/app/pacientes/${patientId}/atendimentos`);

  await expect(page.getByText("5 atendimentos")).toBeVisible();
  await expect(page.getByRole("button", { name: "Voltar aos atendimentos" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/atendimentos-lista-390.png", fullPage: true });

  await page.getByRole("button", { name: /03\/11\/2026 · 10:00/ }).click();
  const detail = page.getByRole("region", { name: "03/11/2026 · 10:00" });
  await expect(detail.getByRole("tabpanel", { name: "Resumo" }).getByText("Sintoma", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  for (const tab of await detail.getByRole("tab").all()) {
    expect((await tab.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  const link = detail.getByRole("button", { name: "Ler evolução completa" });
  expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: "test-results/atendimentos-resumo-390.png", fullPage: true });

  await page.getByRole("button", { name: "Voltar aos atendimentos" }).click();
  await expect(page.getByText("5 atendimentos")).toBeVisible();
});
