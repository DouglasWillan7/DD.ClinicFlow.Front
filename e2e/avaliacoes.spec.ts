import { expect, test, type Page } from "@playwright/test";

const session = {
  userId: "11111111-1111-1111-1111-111111111111",
  email: "ana@clinicavital.com.br",
  phone: "+5511988887777",
  clinicId: "22222222-2222-2222-2222-222222222222",
  clinicName: "Clínica Vital",
  userClinicId: "uc-doctor",
  clinicRole: "Doctor",
  isAdmin: true,
  roles: ["Admin", "Doctor"],
  name: "Ana Martins",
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
const HEIGHT_CM = 178;

const patient = {
  id: patientId,
  documentCountryCode: "BR",
  documentType: "CPF",
  document: "41288755601",
  name: "Mohammad Jaber Abdullah",
  phone: "+5511999990000",
  email: null,
  medicalRecordNumber: 10001,
  bloodType: null,
  birthDate: "1984-03-12",
  notes: null,
  isActive: true,
  createdAtUtc: "2025-01-01T12:00:00Z",
};

// Série do handoff: nove coletas, só a primeira registrou altura — o IMC das demais
// vem do carry-forward que o backend aplica.
const dates = [
  "2025-02-10",
  "2025-04-15",
  "2025-06-20",
  "2025-08-25",
  "2025-10-30",
  "2026-01-12",
  "2026-03-18",
  "2026-05-22",
  "2026-07-28",
];
const weights = [92.4, 91.0, 89.6, 88.8, 87.5, 86.9, 85.8, 84.9, 84.1];
const fat = [28.4, 27.6, 26.5, 25.8, 24.7, 23.9, 23.1, 22.4, 21.9];
const arm = [36.5, 36.8, 37.0, 37.2, 37.4, 37.6, 37.8, 37.9, 38.0];
const waist = [96.0, 94.5, 93.0, 91.8, 90.2, 88.6, 87.1, 85.6, 84.0];

// Na API os ids são UUIDs; aqui o próprio código do catálogo serve de id.
type Parameter = {
  id: string;
  code: string | null;
  name: string;
  unit: string;
  decimals: number;
  min: number | null;
  max: number | null;
  favorable: "None" | "Decrease" | "Increase";
  origin: "Default" | "Library" | "Custom";
  group: string | null;
  hasMeasurements: boolean;
};

function parameter(
  code: string,
  name: string,
  unit: string,
  favorable: Parameter["favorable"],
  range: [number, number] | null,
  extra: Partial<Parameter> = {},
): Parameter {
  return {
    id: code,
    code,
    name,
    unit,
    decimals: 1,
    min: range?.[0] ?? null,
    max: range?.[1] ?? null,
    favorable,
    origin: "Default",
    group: null,
    hasMeasurements: false,
    ...extra,
  };
}

const cardiology = { decimals: 0, origin: "Library", group: "Cardiologia" } as const;

function initialParameters() {
  return {
    inUse: [
      parameter("Peso", "Peso", "kg", "Decrease", [1, 400], { hasMeasurements: true }),
      parameter("Altura", "Altura", "cm", "None", [30, 250], { hasMeasurements: true }),
      parameter("Imc", "IMC", "kg/m²", "Decrease", null),
      parameter("Gordura", "Gordura", "%", "Decrease", [1, 75], { hasMeasurements: true }),
      parameter("Braco", "Braço", "cm", "Increase", [5, 300], { hasMeasurements: true }),
      parameter("Antebraco", "Antebraço", "cm", "Increase", [5, 300]),
      parameter("Cintura", "Cintura", "cm", "Decrease", [5, 300], { hasMeasurements: true }),
      parameter("Coxa", "Coxa", "cm", "Increase", [5, 300]),
      parameter("Panturrilha", "Panturrilha", "cm", "Increase", [5, 300]),
    ],
    hidden: [] as Parameter[],
    suggestions: [
      parameter("PressaoSistolica", "PA sistólica", "mmHg", "None", [40, 300], cardiology),
      parameter("PressaoDiastolica", "PA diastólica", "mmHg", "None", [20, 200], cardiology),
      parameter("FrequenciaCardiaca", "Frequência cardíaca", "bpm", "None", [20, 250], cardiology),
    ],
    others: [] as Parameter[],
  };
}

const assessments = dates
  .map((assessedOn, index) => ({
    id: `a-${index}`,
    patientId,
    assessedOn,
    createdAtUtc: `${assessedOn}T12:00:00Z`,
    measurements: [
      { parameterId: "Peso", value: weights[index] },
      ...(index === 0 ? [{ parameterId: "Altura", value: HEIGHT_CM }] : []),
      { parameterId: "Gordura", value: fat[index] },
      { parameterId: "Braco", value: arm[index] },
      { parameterId: "Cintura", value: waist[index] },
    ],
    bmi: Number((weights[index] / (HEIGHT_CM / 100) ** 2).toFixed(1)),
  }))
  .reverse();

async function mockAvaliacoes(page: Page) {
  await page.clock.setFixedTime(new Date("2026-08-09T12:00:00Z"));
  await page.addInitScript((value) => {
    window.sessionStorage.setItem("clinicflow.session", JSON.stringify(value));
  }, session);

  // A lista de parâmetros muda durante o teste: a rota guarda o estado, como a API faria.
  let parameters = initialParameters();

  await page.route("http://localhost:5094/**", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    let body: unknown = [];
    if (url.pathname === "/assessments/parameters") {
      if (method === "PUT") {
        const wanted = route.request().postDataJSON() as { inUse: string[]; hidden: string[] };
        const all = [...parameters.inUse, ...parameters.hidden, ...parameters.suggestions];
        const pick = (ids: string[]) => ids.map((id) => all.find((item) => item.id === id)!);
        const listed = new Set([...wanted.inUse, ...wanted.hidden]);
        parameters = {
          inUse: pick(wanted.inUse),
          hidden: pick(wanted.hidden),
          suggestions: all.filter((item) => item.origin === "Library" && !listed.has(item.id)),
          others: [],
        };
      } else if (method === "POST") {
        const created = route.request().postDataJSON() as Omit<Parameter, "id">;
        parameters = {
          ...parameters,
          inUse: [
            ...parameters.inUse,
            { ...created, id: "criado-1", code: null, origin: "Custom", group: null, hasMeasurements: false },
          ],
        };
      }
      return route.fulfill({ status: 200, json: parameters });
    }
    if (url.pathname === "/clinics/current") {
      body = {
        id: session.clinicId,
        name: "Clínica Vital",
        timeZoneId: "America/Sao_Paulo",
        phone: null,
        address: null,
        plan: "Clinic",
        subscriptionStatus: "Active",
        maxDoctors: null,
        createdAtUtc: "2026-07-01T12:00:00Z",
      };
    } else if (url.pathname === `/patients/${patientId}`) {
      body = patient;
    } else if (url.pathname === "/patients") {
      body = [patient];
    } else if (url.pathname === `/assessments/patients/${patientId}`) {
      body = assessments;
    } else if (url.pathname === "/users/me") {
      body = {
        userId: session.userId,
        email: session.email,
        phone: session.phone,
        name: session.name,
        role: session.clinicRole,
        isAdmin: session.isAdmin,
        medicalLicense: null,
        medicalLicenseState: null,
        specialty: null,
      };
    }
    return route.fulfill({ status: 200, json: body });
  });
}

test("percorre tabela, gráfico agrupado, individual e o modal de registro", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mockAvaliacoes(page);
  await page.goto(`/app/pacientes/${patientId}/avaliacoes`);

  await expect(page.getByText("9 avaliações · fev 25 – jul 26")).toBeVisible();

  // Linha mais recente no topo: peso medido e IMC derivado da altura de fev/25.
  const latest = page.getByRole("row").filter({ hasText: "28/07/2026" });
  await expect(latest.getByRole("cell", { name: /^84,1/ })).toBeVisible();
  await expect(latest.getByRole("cell", { name: /^26,5/ })).toBeVisible();
  await expect(latest.getByRole("cell", { name: /−0,8 evolução favorável/ })).toBeVisible();

  await page.getByRole("button", { name: "Gráfico" }).click();
  await expect(page.getByRole("img", { name: /Evolução de Peso/ })).toBeVisible();

  await page.getByRole("button", { name: "Individual" }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Peso" }).first(),
  ).toContainText("84,1");

  await page.getByRole("button", { name: "Nova avaliação" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText("Anterior: 84,1 kg")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

// A tabela tem dez colunas: ela pode rolar dentro do próprio card, a página não.
for (const width of [1440, 1280, 960, 640, 390]) {
  test(`a página não rola na horizontal em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockAvaliacoes(page);
    await page.goto(`/app/pacientes/${patientId}/avaliacoes`);
    await expect(page.getByText("9 avaliações · fev 25 – jul 26")).toBeVisible();

    const scrollX = await page.evaluate(() => {
      window.scrollTo(2000, 0);
      const x = window.scrollX;
      window.scrollTo(0, 0);
      return x;
    });

    expect(scrollX).toBe(0);
  });
}

test("o médico monta a própria lista de parâmetros e a tabela acompanha", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mockAvaliacoes(page);
  await page.goto(`/app/pacientes/${patientId}/avaliacoes`);
  await expect(page.getByText("9 avaliações · fev 25 – jul 26")).toBeVisible();

  await page.getByRole("button", { name: "Parâmetros" }).click();
  const dialog = page.getByRole("dialog", { name: "Parâmetros da avaliação" });
  await expect(dialog.getByRole("heading", { name: /Em uso/ })).toContainText("9");

  // Sugestão de especialidade entra em uso e vira coluna, sem fechar o diálogo.
  await dialog.getByRole("button", { name: "Adicionar PA sistólica" }).click();
  await expect(dialog.getByRole("heading", { name: /Em uso/ })).toContainText("10");
  await expect(dialog.getByText("Sugestão de Cardiologia")).toBeVisible();

  // Padrão do sistema sai da lista só como oculto.
  await dialog.getByRole("button", { name: "Ocultar Coxa" }).click();
  await expect(dialog.getByRole("heading", { name: /Ocultos/ })).toContainText("1");

  await dialog.getByRole("button", { name: "Criar parâmetro" }).click();
  const form = page.getByRole("dialog", { name: "Novo parâmetro" });
  await form.getByLabel("Nome").fill("Escore de fadiga");
  await form.getByLabel("Unidade").fill("pts");
  await form.getByLabel("Casas decimais").selectOption("0");
  await form.getByRole("button", { name: "Salvar parâmetro" }).click();

  await expect(dialog.getByText("Criado por você")).toBeVisible();
  await dialog.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();

  await expect(page.getByRole("columnheader", { name: /PA sistólica/ })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: /Escore de fadiga/ })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: /Coxa/ })).toHaveCount(0);

  // O formulário de nova avaliação segue a mesma lista.
  await page.getByRole("button", { name: "Nova avaliação" }).click();
  await expect(page.getByLabel("PA sistólica (mmHg)")).toBeVisible();
  await expect(page.getByLabel("Escore de fadiga (pts)")).toBeVisible();
  await expect(page.getByLabel("Coxa (cm)")).toHaveCount(0);
});

// No celular o diálogo de parâmetros tem de caber: linhas com três botões de 44px e o
// formulário de criação não podem empurrar a página nem o próprio diálogo para o lado.
test("o diálogo de parâmetros cabe em 390px, na lista e no formulário", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAvaliacoes(page);
  await page.goto(`/app/pacientes/${patientId}/avaliacoes`);
  await expect(page.getByText("9 avaliações · fev 25 – jul 26")).toBeVisible();

  await page.getByRole("button", { name: "Parâmetros" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: /Em uso/ })).toBeVisible();

  async function overflow() {
    return dialog.evaluate((node) => {
      const widest = Math.max(
        ...[...node.querySelectorAll("*")].map((child) => child.getBoundingClientRect().right),
      );
      return { widest: Math.round(widest), viewport: window.innerWidth };
    });
  }

  const list = await overflow();
  expect(list.widest).toBeLessThanOrEqual(list.viewport);
  for (const name of ["Subir Altura", "Descer Altura", "Ocultar Altura"]) {
    const box = await dialog.getByRole("button", { name }).boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }

  await dialog.getByRole("button", { name: "Criar parâmetro" }).click();
  await expect(page.getByRole("dialog", { name: "Novo parâmetro" })).toBeVisible();
  const form = await overflow();
  expect(form.widest).toBeLessThanOrEqual(form.viewport);
});
