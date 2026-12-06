import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../api/client";
import type { AssessmentParameterSet, BodyAssessment, Patient } from "../../api/types";
import {
  assessment as assessmentOf,
  catalog,
  customParameter,
  defaultSet,
} from "./assessmentTestData";
import { PatientAssessmentsPage } from "./PatientAssessmentsPage";

const { requestMock, navigateMock } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  navigateMock: vi.fn(),
}));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ request: requestMock }),
}));
vi.mock("../patient-actions/ClinicalAccessEmailAction", () => ({
  ClinicalAccessEmailAction: ({ patientId }: { patientId: string }) => (
    <button type="button">Enviar autorização de {patientId}</button>
  ),
}));
vi.mock("../../app/navigation", () => ({
  useNavigate: () => navigateMock,
  Link: ({ to, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) => (
    <a href={to} {...props}>{children}</a>
  ),
}));

const patient: Patient = {
  id: "p-1",
  documentCountryCode: "BR",
  documentType: "CPF",
  document: "52998224725",
  medicalRecordNumber: 48213,
  bloodType: null,
  sexForClinicalUse: null,
  name: "Rita de Cássia Alves",
  phone: "+5511988776655",
  email: null,
  birthDate: "1984-03-12",
  notes: null,
  isActive: true,
  createdAtUtc: "2025-01-01T12:00:00Z",
};

function assessment(
  assessedOn: string,
  measurements: Array<[string, number]>,
  bmi: number | null,
): BodyAssessment {
  return assessmentOf(assessedOn, measurements, bmi, patient.id);
}

/** Responde as três leituras da página; `set` é a lista de parâmetros do médico. */
function mockRoutes(
  list: BodyAssessment[] = history,
  set: AssessmentParameterSet = defaultSet(),
) {
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/patients/${patient.id}`) return Promise.resolve(patient);
    if (path === "/assessments/parameters" && !init?.method) return Promise.resolve(set);
    if (path === `/assessments/patients/${patient.id}` && init?.method === "POST") {
      return Promise.resolve(list[0]);
    }
    if (path === `/assessments/patients/${patient.id}`) return Promise.resolve(list);
    return Promise.reject(new Error(`rota inesperada: ${path}`));
  });
}

const history: BodyAssessment[] = [
  assessment(
    "2026-07-28",
    [
      ["Peso", 84.1],
      ["Altura", 178],
      ["Braco", 38],
    ],
    26.5,
  ),
  assessment(
    "2026-05-22",
    [
      ["Peso", 84.9],
      ["Braco", 37.9],
    ],
    26.8,
  ),
];

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <PatientAssessmentsPage patientId={patient.id} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  requestMock.mockReset();
  navigateMock.mockReset();
  mockRoutes();
});

test("abre na tabela, com a mais recente no topo e a variação de cada métrica", async () => {
  renderPage();

  expect(await screen.findByText("2 avaliações · mai 26 – jul 26")).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(patient.name);
  expect(screen.getByRole("heading", { level: 2, name: "Avaliações físicas" }))
    .toBeVisible();
  expect(screen.getByRole("link", { name: "Avaliações físicas" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  const rows = screen.getAllByRole("row").slice(1); // pula o cabeçalho
  expect(within(rows[0]).getByText("28/07/2026")).toBeInTheDocument();
  expect(within(rows[1]).getByText("22/05/2026")).toBeInTheDocument();

  // Peso caiu 0,8 — favorável, e a direção não depende só da cor.
  const peso = within(rows[0]).getByText("−0,8");
  expect(peso).toHaveTextContent("evolução favorável");

  // IMC vem derivado do backend, não de uma medida digitada.
  expect(within(rows[0]).getByText("26,5")).toBeInTheDocument();
});

test("métrica sem medição na avaliação aparece como lacuna, sem variação inventada", async () => {
  renderPage();
  const rows = (await screen.findAllByRole("row")).slice(1);

  // Nenhuma coxa foi medida em nenhuma das duas avaliações.
  expect(within(rows[0]).getAllByText("—").length).toBeGreaterThan(0);
});

test("estado vazio descreve a própria aba sem mencionar a figura removida", async () => {
  mockRoutes([]);

  renderPage();

  expect(await screen.findByText("A primeira avaliação aparece aqui e passa a servir de base para as variações seguintes.")).toBeVisible();
  expect(screen.queryByText(/figura/i)).not.toBeInTheDocument();
});

test("oculta controles clínicos enquanto a autorização está pendente", async () => {
  requestMock.mockImplementation((path: string) => {
    if (path === `/patients/${patient.id}`) return Promise.resolve(patient);
    if (path === "/assessments/parameters") return Promise.resolve(defaultSet());
    if (
      path === `/assessments/patients/${patient.id}` ||
      path === `/exams/patients/${patient.id}/clinical-summary`
    ) {
      return Promise.reject(
        new ApiError("Usuário sem acesso clínico ao paciente.", 403),
      );
    }
    return Promise.reject(new Error(`rota inesperada: ${path}`));
  });

  renderPage();

  expect(await screen.findByRole("heading", { name: "Acesso clínico pendente" }))
    .toBeVisible();
  expect(screen.queryByRole("button", { name: "Nova avaliação" }))
    .not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: `Enviar autorização de ${patient.id}` }))
    .toBeVisible();
  expect(screen.queryByText("Algo saiu do fluxo")).not.toBeInTheDocument();
});

test("alterna para gráfico e desliga uma métrica pelos chips", async () => {
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: "Gráfico" }));

  const peso = screen.getByRole("button", { name: "Peso" });
  expect(peso).toHaveAttribute("aria-pressed", "true");
  expect(
    screen.getByRole("img", { name: /Evolução de Peso, IMC/ }),
  ).toBeInTheDocument();

  await user.click(peso);
  expect(peso).toHaveAttribute("aria-pressed", "false");
  expect(
    screen.getByRole("img", { name: /^Evolução de IMC/ }),
  ).toBeInTheDocument();
});

test("sem nenhuma métrica ativa o gráfico explica o que fazer", async () => {
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: "Gráfico" }));
  for (const label of [
    "Peso",
    "IMC",
    "Gordura",
    "Braço",
    "Antebraço",
    "Cintura",
    "Coxa",
    "Panturrilha",
  ]) {
    await user.click(screen.getByRole("button", { name: label }));
  }

  expect(
    screen.getByText("Selecione ao menos uma métrica acima para visualizar o gráfico."),
  ).toBeInTheDocument();
});

test("o modo individual mostra um card por métrica com último valor e variação", async () => {
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: "Gráfico" }));
  await user.click(screen.getByRole("button", { name: "Individual" }));

  const cards = screen.getAllByRole("listitem");
  expect(within(cards[0]).getByText("Peso")).toBeInTheDocument();
  expect(within(cards[0]).getByText("84,1")).toBeInTheDocument();
  expect(within(cards[0]).getByText(/−0,8/)).toBeInTheDocument();
  expect(
    within(cards[6]).getByText("Nenhuma medição de coxa registrada."),
  ).toBeInTheDocument();
});

test("registra a avaliação com o que foi preenchido e não herda campo vazio", async () => {
  const user = userEvent.setup();

  renderPage();
  await user.click(await screen.findByRole("button", { name: /Nova avaliação/ }));

  // O campo mostra a medida anterior como referência, sem preencher o input.
  const peso = screen.getByLabelText("Peso (kg)");
  expect(peso).toHaveValue("");
  expect(screen.getByText("Anterior: 84,1 kg")).toBeInTheDocument();

  await user.type(peso, "83,4");
  await user.click(screen.getByRole("button", { name: "Salvar avaliação" }));

  await waitFor(() => {
    expect(requestMock).toHaveBeenCalledWith(
      `/assessments/patients/${patient.id}`,
      expect.objectContaining({ method: "POST" }),
    );
  });

  const post = requestMock.mock.calls.find(
    ([, init]) => (init as RequestInit | undefined)?.method === "POST",
  )!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({
    assessedOn: expect.any(String),
    measurements: [{ parameterId: "Peso", value: 83.4 }],
  });
});

test("modal barra valor fora da faixa da grandeza antes de chamar a API", async () => {
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: /Nova avaliação/ }));
  await user.type(screen.getByLabelText("Braço (cm)"), "380");
  await user.click(screen.getByRole("button", { name: "Salvar avaliação" }));

  expect(await screen.findByText("Informe entre 5 e 300 cm.")).toBeInTheDocument();
  expect(
    requestMock.mock.calls.some(
      ([, init]) => (init as RequestInit | undefined)?.method === "POST",
    ),
  ).toBe(false);
});

test("a nota da tabela explica as cores das colunas que estão na lista", async () => {
  renderPage();

  expect(
    await screen.findByText(
      "Variação relativa à avaliação anterior. Verde indica evolução favorável: queda em peso, IMC, gordura e cintura; aumento em braço, antebraço, coxa e panturrilha. O IMC é calculado a partir do peso e da altura registrados.",
    ),
  ).toBeVisible();
});

test("a lista do médico define as colunas da tabela e os campos do formulário", async () => {
  const user = userEvent.setup();
  mockRoutes(
    [
      assessment("2026-07-28", [["PressaoSistolica", 128], ["Peso", 84.1]], null),
      assessment("2026-05-22", [["PressaoSistolica", 140], ["Peso", 84.9]], null),
    ],
    defaultSet({
      inUse: [catalog.PressaoSistolica, catalog.PressaoDiastolica, catalog.Peso],
      hidden: [catalog.Altura, catalog.Imc, catalog.Braco],
      suggestions: [catalog.FrequenciaCardiaca],
    }),
  );

  renderPage();

  const headers = (await screen.findAllByRole("columnheader")).map((cell) => cell.textContent);
  expect(headers.slice(1, 4)).toEqual(["PA sistólicammHg", "PA diastólicammHg", "Pesokg"]);
  expect(screen.queryByRole("columnheader", { name: /IMC/ })).not.toBeInTheDocument();

  // Pressão é inteira e não tem sentido favorável: a variação aparece sem virar boa ou má notícia.
  const latest = screen.getAllByRole("row")[1];
  expect(within(latest).getByText("128")).toBeInTheDocument();
  expect(within(latest).getByText("−12")).toHaveTextContent("sem indicação de melhora ou piora");
  expect(
    screen.getByText(/PA sistólica e PA diastólica mostram a variação em cinza/),
  ).toBeVisible();

  await user.click(screen.getByRole("button", { name: /Nova avaliação/ }));
  expect(screen.getByLabelText("PA sistólica (mmHg)")).toBeInTheDocument();
  expect(screen.getByText("Anterior: 128 mmHg")).toBeInTheDocument();
  expect(screen.queryByLabelText("Braço (cm)")).not.toBeInTheDocument();

  await user.type(screen.getByLabelText("PA sistólica (mmHg)"), "120,5");
  await user.click(screen.getByRole("button", { name: "Salvar avaliação" }));
  expect(await screen.findByText("Informe um número inteiro.")).toBeInTheDocument();
});

test("parâmetro fora da lista com medição no paciente é avisado e pode ser mostrado", async () => {
  const user = userEvent.setup();
  const fromColleague = customParameter("c-colega", "Escore de fadiga", "pts", { decimals: 0 });
  mockRoutes(
    [
      assessment("2026-07-28", [["Peso", 84.1], ["Cintura", 84], ["c-colega", 31]], null),
      assessment("2026-05-22", [["Peso", 84.9], ["Cintura", 86]], null),
    ],
    defaultSet({
      inUse: defaultSet().inUse.filter((item) => item.id !== "Cintura"),
      hidden: [catalog.Cintura],
      others: [fromColleague],
    }),
  );

  renderPage();

  expect(
    await screen.findByText(
      /Cintura e Escore de fadiga estão fora dos seus parâmetros e têm medições neste paciente\./,
    ),
  ).toBeVisible();
  expect(screen.queryByRole("columnheader", { name: /Cintura/ })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Mostrar na tabela" }));

  expect(screen.getByRole("columnheader", { name: /Cintura/ })).toBeVisible();
  expect(screen.getByRole("columnheader", { name: /Escore de fadiga/ })).toBeVisible();
  expect(within(screen.getAllByRole("row")[1]).getByText("31")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ocultar da tabela" })).toBeVisible();
});

test("parâmetro oculto sem medição no paciente não gera aviso", async () => {
  mockRoutes(history, defaultSet({
    inUse: defaultSet().inUse.filter((item) => item.id !== "Coxa"),
    hidden: [catalog.Coxa],
  }));

  renderPage();

  expect(await screen.findByText("2 avaliações · mai 26 – jul 26")).toBeInTheDocument();
  expect(screen.queryByText(/fora dos seus parâmetros/)).not.toBeInTheDocument();
});

test("medição de parâmetro desconhecido faz a lista ser relida uma vez", async () => {
  mockRoutes([assessment("2026-07-28", [["Peso", 84.1], ["c-novo", 7]], null)]);

  renderPage();

  await screen.findByText("1 avaliação · jul 26");
  await waitFor(() => {
    expect(requestMock.mock.calls.filter(([path]) => path === "/assessments/parameters"))
      .toHaveLength(2);
  });
});

test("o botão Parâmetros abre a lista do médico", async () => {
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: "Parâmetros" }));

  const dialog = screen.getByRole("dialog", { name: "Parâmetros da avaliação" });
  expect(within(dialog).getByRole("heading", { name: /Em uso/ })).toHaveTextContent("9");
  expect(within(dialog).getByRole("button", { name: "Adicionar PA sistólica" })).toBeVisible();

  await user.click(within(dialog).getByRole("button", { name: "Concluir" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("falha ao carregar os parâmetros é dita e pode ser tentada de novo", async () => {
  requestMock.mockImplementation((path: string) => {
    if (path === `/patients/${patient.id}`) return Promise.resolve(patient);
    if (path === `/assessments/patients/${patient.id}`) return Promise.resolve(history);
    return Promise.reject(new ApiError("Falha interna.", 500));
  });

  renderPage();

  expect(await screen.findByText("Não foi possível carregar os parâmetros da avaliação."))
    .toBeVisible();
  expect(screen.getByRole("button", { name: "Parâmetros" })).toBeDisabled();
  expect(screen.getByRole("button", { name: /Nova avaliação/ })).toBeDisabled();
});
