import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { ExamComparisonPanel } from "./ExamComparisonPanel";
import { comparisonPayload, julyExamId } from "./examComparisonTestData";

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }));

vi.mock("../../../auth/AuthProvider", () => ({
  useAuth: () => ({ request: requestMock }),
}));

const handlers = {
  onClearScope: vi.fn(),
  onOpenExam: vi.fn(),
  onViewChange: vi.fn(),
  onAttach: vi.fn(),
};

function renderPanel(props: Partial<Parameters<typeof ExamComparisonPanel>[0]> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ExamComparisonPanel
        patientId="patient-1"
        patientName="Rita de Cássia Alves"
        canAttachDocument
        {...handlers}
        {...props}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  requestMock.mockReset();
  requestMock.mockResolvedValue(comparisonPayload());
  Object.values(handlers).forEach((handler) => handler.mockReset());
});

test("mostra um exame por linha e as coletas em colunas, da mais recente para a mais antiga", async () => {
  renderPanel();

  const table = await screen.findByRole("table");
  expect(requestMock).toHaveBeenCalledWith("/exams/patients/patient-1/comparison");
  expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
    "Exame", "Referência", "24/11/2026Coleta 3", "14/07/2026Coleta 2", "10/03/2026Coleta 1",
  ]);
  expect(within(table).getAllByRole("rowheader").map((header) => header.textContent)).toEqual([
    "Glicose em jejummg/dL", "Vitamina Dng/mL", "CreatininaSoro · mg/dL", "CreatininaUrina · mg/dL",
  ]);
  expect(screen.getByText("3 coletas com laudo validado · mar 26 – nov 26")).toBeInTheDocument();

  const glucose = within(table).getByRole("row", { name: /Glicose em jejum/ });
  expect(within(glucose).getByText("70 a 99")).toBeInTheDocument();
  expect(within(glucose).getByText("−7,7%")).toBeInTheDocument();
  // Vitamina D não foi medida em julho: a célula diz isso em vez de ficar vazia.
  const vitaminD = within(table).getByRole("row", { name: /Vitamina D/ });
  expect(within(vitaminD).getByText("Sem resultado nesta coleta")).toBeInTheDocument();
  // A referência é a mesma célula do laudo: faixa e a quem ela se destina.
  expect(within(table).getByText("Mulheres adultas")).toBeInTheDocument();
});

test("o valor fora da referência é anunciado por texto, e clicar nele abre o laudo de origem", async () => {
  const user = userEvent.setup();
  renderPanel();

  const altered = await screen.findByRole("button", {
    name: "Glicose em jejum, 14/07/2026: 104 mg/dL, Elevado, −11,9% sobre a coleta anterior. Abrir o laudo",
  });
  expect(screen.getByRole("button", {
    name: "Glicose em jejum, 24/11/2026: 96 mg/dL, −7,7% sobre a coleta anterior. Abrir o laudo",
  })).toBeInTheDocument();
  expect(screen.getByRole("button", {
    name: "Creatinina (Urina), 24/11/2026: 104 mg/dL, Limítrofe. Abrir o laudo",
  })).toBeInTheDocument();

  await user.click(altered);
  expect(handlers.onOpenExam).toHaveBeenCalledWith(julyExamId);
});

test("busca e chips filtram as linhas, e o filtro sem resultado oferece limpar", async () => {
  const user = userEvent.setup();
  renderPanel();
  await screen.findByRole("table");

  await user.click(screen.getByRole("button", { name: "Fora da referência" }));
  expect(screen.getAllByRole("rowheader").map((header) => header.textContent)).toEqual(["Vitamina Dng/mL"]);
  // Só as coletas em que as linhas filtradas têm resultado viram coluna.
  expect(screen.queryByRole("columnheader", { name: /14\/07\/2026/ })).not.toBeInTheDocument();

  await user.type(screen.getByRole("searchbox", { name: "Buscar exame no comparativo" }), "glicose");
  expect(screen.getByText("Nenhum exame corresponde aos filtros.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
  expect(screen.getAllByRole("rowheader")).toHaveLength(4);
});

test("quem vem de um laudo vê só os exames dele e pode voltar a todos", async () => {
  const user = userEvent.setup();
  renderPanel({ scopeExamId: julyExamId, scopeExamName: "Perfil lipídico" });
  await screen.findByRole("table");

  expect(screen.getAllByRole("rowheader").map((header) => header.textContent)).toEqual(["Glicose em jejummg/dL"]);
  expect(screen.getByText("Só os exames do laudo “Perfil lipídico”")).toBeInTheDocument();
  // As coletas dos outros laudos continuam: é com elas que se compara.
  expect(screen.getByRole("columnheader", { name: /24\/11\/2026/ })).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Mostrar todos os exames" }));
  expect(handlers.onClearScope).toHaveBeenCalledTimes(1);
});

test("laudo sem série comparável não recorta a tabela", async () => {
  renderPanel({ scopeExamId: "exam-sem-serie", scopeExamName: "Ecocardiograma" });
  await screen.findByRole("table");

  expect(screen.getAllByRole("rowheader")).toHaveLength(4);
  expect(screen.queryByText(/Só os exames do laudo/)).not.toBeInTheDocument();
});

test("o gráfico abre com as séries que já saíram da referência e deixa ligar e desligar", async () => {
  const user = userEvent.setup();
  renderPanel();
  await screen.findByRole("table");

  await user.click(screen.getByRole("button", { name: "Gráfico" }));
  const chips = screen.getByRole("group", { name: "Exames exibidos" });
  // Só séries com dois valores numéricos têm linha para desenhar.
  expect(within(chips).getAllByRole("button").map((chip) => chip.textContent)).toEqual(["Glicose em jejum", "Vitamina D"]);
  expect(within(chips).getByRole("button", { name: "Glicose em jejum" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("img", { name: "Evolução de Glicose em jejum, Vitamina D em 3 coletas" })).toBeInTheDocument();
  expect(screen.getByRole("button", {
    name: "14/07/2026: Glicose em jejum 104 mg/dL, Vitamina D sem medição",
  })).toBeInTheDocument();

  await user.click(within(chips).getByRole("button", { name: "Vitamina D" }));
  expect(screen.getByRole("img", { name: "Evolução de Glicose em jejum em 3 coletas" })).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Individual" }));
  const card = screen.getByRole("listitem");
  expect(within(card).getByText("96")).toBeInTheDocument();
  expect(within(card).getByText("−7,7%")).toBeInTheDocument();
  expect(within(card).getByText("Referência 70 a 99")).toBeInTheDocument();

  await user.click(within(chips).getByRole("button", { name: "Glicose em jejum" }));
  expect(screen.getByText("Selecione ao menos um exame acima para visualizar o gráfico.")).toBeInTheDocument();
});

test("paciente sem laudo validado vê a explicação, e a falha oferece tentar de novo", async () => {
  requestMock.mockResolvedValueOnce({ series: [] });
  const { unmount } = renderPanel();
  expect(await screen.findByText(/O comparativo aparece quando houver um laudo validado/)).toBeInTheDocument();
  expect(screen.getByText("Nenhum laudo validado com resultados")).toBeInTheDocument();
  unmount();

  requestMock.mockRejectedValueOnce(new Error("falhou"));
  renderPanel();
  expect(await screen.findByText("Não foi possível carregar o comparativo de exames.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Tentar/ })).toBeInTheDocument();
});

test("o cabeçalho troca de vista e mantém o Anexar laudo", async () => {
  const user = userEvent.setup();
  renderPanel();
  await screen.findByRole("table");

  const views = screen.getByRole("group", { name: "O que mostrar dos exames" });
  expect(within(views).getByRole("button", { name: "Comparativo" })).toHaveAttribute("aria-pressed", "true");
  await user.click(within(views).getByRole("button", { name: "Laudos" }));
  expect(handlers.onViewChange).toHaveBeenCalledWith("laudos");

  await user.click(screen.getByRole("button", { name: "Anexar laudo" }));
  expect(handlers.onAttach).toHaveBeenCalledTimes(1);
});
