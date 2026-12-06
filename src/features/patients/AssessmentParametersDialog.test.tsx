import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../api/client";
import type { AssessmentParameterSet } from "../../api/types";
import { AssessmentParametersDialog } from "./AssessmentParametersDialog";
import { assessmentParametersKey } from "./assessmentParameters";
import { catalog, customParameter, defaultSet } from "./assessmentTestData";

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ request: requestMock }),
}));

const closeMock = vi.fn();

/** O diálogo lê a lista do cache, como na página: cada resposta da API a substitui. */
function Harness({ initial }: { initial: AssessmentParameterSet }) {
  const { data } = useQuery({
    queryKey: assessmentParametersKey,
    queryFn: () => initial,
    initialData: initial,
    staleTime: Infinity,
  });
  return <AssessmentParametersDialog set={data} onClose={closeMock} />;
}

function renderDialog(initial: AssessmentParameterSet = defaultSet()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <Harness initial={initial} />
    </QueryClientProvider>,
  );
}

function lastCall() {
  const [path, init] = requestMock.mock.calls.at(-1) as [string, RequestInit];
  return { path, method: init.method, body: init.body ? JSON.parse(init.body as string) : undefined };
}

function names(section: string) {
  const list = within(screen.getByRole("region", { name: new RegExp(`^${section}`) })).getByRole("list");
  return within(list).getAllByRole("listitem").map((item) => item.querySelector("b")?.firstChild?.textContent);
}

beforeEach(() => {
  requestMock.mockReset();
  closeMock.mockReset();
});

test("mostra a lista em uso com a origem de cada parâmetro e as sugestões por especialidade", () => {
  renderDialog();

  expect(names("Em uso")).toEqual([
    "Peso", "Altura", "IMC", "Gordura", "Braço", "Antebraço", "Cintura", "Coxa", "Panturrilha",
  ]);
  expect(screen.getByText("Calculado a partir do peso e da altura")).toBeVisible();
  expect(screen.getByText("Só no formulário · alimenta o IMC")).toBeVisible();
  expect(screen.queryByRole("region", { name: /^Ocultos/ })).not.toBeInTheDocument();
  expect(screen.getByText("Cardiologia")).toBeVisible();
  expect(screen.getByText("Reumatologia e dor")).toBeVisible();
  // Padrão do sistema só pode ser ocultado: não há editar nem remover.
  expect(screen.queryByRole("button", { name: "Editar Peso" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Remover da lista Peso|Excluir Peso/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Subir Peso" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Descer Panturrilha" })).toBeDisabled();
});

test("reordenar grava a lista inteira na nova ordem e mantém o foco no parâmetro movido", async () => {
  const user = userEvent.setup();
  const moved = defaultSet({
    inUse: [catalog.Altura, catalog.Peso, ...defaultSet().inUse.slice(2)],
  });
  requestMock.mockResolvedValue(moved);
  renderDialog();

  await user.click(screen.getByRole("button", { name: "Descer Peso" }));

  expect(lastCall()).toMatchObject({ path: "/assessments/parameters", method: "PUT" });
  expect(lastCall().body.inUse.slice(0, 3)).toEqual(["Altura", "Peso", "Imc"]);
  expect(lastCall().body.hidden).toEqual([]);
  await waitFor(() => expect(names("Em uso").slice(0, 2)).toEqual(["Altura", "Peso"]));
  expect(screen.getByRole("button", { name: "Descer Peso" })).toHaveFocus();
});

test("ocultar leva o parâmetro para Ocultos e voltar a usar o devolve ao fim da lista", async () => {
  const user = userEvent.setup();
  const hidden = defaultSet({
    inUse: defaultSet().inUse.filter((item) => item.id !== "Coxa"),
    hidden: [{ ...catalog.Coxa, hasMeasurements: true }],
  });
  requestMock.mockResolvedValueOnce(hidden);
  renderDialog();

  await user.click(screen.getByRole("button", { name: "Ocultar Coxa" }));

  expect(lastCall().body.hidden).toEqual(["Coxa"]);
  expect(lastCall().body.inUse).not.toContain("Coxa");
  const section = await screen.findByRole("region", { name: /^Ocultos/ });
  expect(within(section).getByText(/Saem do formulário e da tabela/)).toBeVisible();
  expect(within(section).getByText("Padrão do sistema · tem medições guardadas")).toBeVisible();
  expect(screen.getByRole("button", { name: "Voltar a usar Coxa" })).toHaveFocus();

  requestMock.mockResolvedValueOnce(defaultSet({
    inUse: [...hidden.inUse, catalog.Coxa],
  }));
  await user.click(screen.getByRole("button", { name: "Voltar a usar Coxa" }));

  expect(lastCall().body.inUse.at(-1)).toBe("Coxa");
  expect(lastCall().body.hidden).toEqual([]);
  await waitFor(() => expect(names("Em uso").at(-1)).toBe("Coxa"));
});

test("adicionar uma sugestão a põe em uso; sem medição ela pode sair da lista", async () => {
  const user = userEvent.setup();
  const added = defaultSet({
    inUse: [...defaultSet().inUse, catalog.PressaoSistolica],
    suggestions: defaultSet().suggestions.filter((item) => item.id !== "PressaoSistolica"),
  });
  requestMock.mockResolvedValueOnce(added);
  renderDialog();

  await user.click(screen.getByRole("button", { name: "Adicionar PA sistólica" }));

  expect(lastCall().body.inUse.at(-1)).toBe("PressaoSistolica");
  await waitFor(() => expect(names("Em uso").at(-1)).toBe("PA sistólica"));
  expect(screen.getByText("Sugestão de Cardiologia")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Adicionar PA sistólica" })).not.toBeInTheDocument();

  requestMock.mockResolvedValueOnce(defaultSet());
  await user.click(screen.getByRole("button", { name: "Remover da lista PA sistólica" }));

  expect(lastCall()).toMatchObject({ path: "/assessments/parameters", method: "PUT" });
  expect(lastCall().body.inUse).not.toContain("PressaoSistolica");
  expect(lastCall().body.hidden).not.toContain("PressaoSistolica");
});

test("sugestão com medição só pode ser ocultada", () => {
  renderDialog(defaultSet({
    inUse: [...defaultSet().inUse, { ...catalog.PressaoSistolica, hasMeasurements: true }],
  }));

  expect(screen.queryByRole("button", { name: "Remover da lista PA sistólica" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ocultar PA sistólica" })).toBeVisible();
});

test("cria um parâmetro e volta para a lista com ele em uso", async () => {
  const user = userEvent.setup();
  const created = customParameter("c-1", "Escore de fadiga", "pts", { decimals: 0, min: 0, max: 52, favorable: "Decrease" });
  requestMock.mockResolvedValueOnce(defaultSet({ inUse: [...defaultSet().inUse, created] }));
  renderDialog();

  await user.click(screen.getByRole("button", { name: "Criar parâmetro" }));

  const form = screen.getByRole("dialog", { name: "Novo parâmetro" });
  // Nem sempre subir ou descer é melhora: a variação começa sem indicação.
  expect(within(form).getByRole("button", { name: "Não indicar" })).toHaveAttribute("aria-pressed", "true");

  await user.click(within(form).getByRole("button", { name: "Salvar parâmetro" }));
  expect(await within(form).findByText("Informe o nome do parâmetro.")).toBeVisible();
  expect(within(form).getByText("Informe a unidade.")).toBeVisible();
  expect(requestMock).not.toHaveBeenCalled();

  await user.type(within(form).getByLabelText("Nome"), "Escore de fadiga");
  await user.type(within(form).getByLabelText("Unidade"), "pts");
  await user.selectOptions(within(form).getByLabelText("Casas decimais"), "0");
  await user.type(within(form).getByLabelText("Valor mínimo aceito"), "0");
  await user.type(within(form).getByLabelText("Valor máximo aceito"), "52");
  await user.click(within(form).getByRole("button", { name: "Quando desce" }));
  await user.click(within(form).getByRole("button", { name: "Salvar parâmetro" }));

  expect(lastCall()).toEqual({
    path: "/assessments/parameters",
    method: "POST",
    body: { name: "Escore de fadiga", unit: "pts", decimals: 0, min: 0, max: 52, favorable: "Decrease" },
  });
  expect(await screen.findByRole("dialog", { name: "Parâmetros da avaliação" })).toBeVisible();
  expect(names("Em uso").at(-1)).toBe("Escore de fadiga");
  expect(screen.getByText("Criado por você")).toBeVisible();
  expect(screen.getByRole("button", { name: "Editar Escore de fadiga" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Excluir Escore de fadiga" })).toBeVisible();
});

test("nome que já existe na lista é barrado antes de chamar a API", async () => {
  const user = userEvent.setup();
  renderDialog();

  await user.click(screen.getByRole("button", { name: "Criar parâmetro" }));
  await user.type(screen.getByLabelText("Nome"), "pa sistolica");
  await user.type(screen.getByLabelText("Unidade"), "mmHg");
  await user.click(screen.getByRole("button", { name: "Salvar parâmetro" }));

  expect(await screen.findByText(/Já existe um parâmetro com este nome/)).toBeVisible();
  expect(requestMock).not.toHaveBeenCalled();
});

test("parâmetro com medição edita nome e faixa, com unidade e casas travadas, e não pode ser excluído", async () => {
  const user = userEvent.setup();
  const measured = customParameter("c-1", "Escore de fadiga", "pts", {
    decimals: 0, min: 0, max: 52, hasMeasurements: true,
  });
  const set = defaultSet({ inUse: [...defaultSet().inUse, measured] });
  requestMock.mockResolvedValueOnce(
    defaultSet({ inUse: [...defaultSet().inUse, { ...measured, name: "Fadiga (FACIT)", max: 60 }] }),
  );
  renderDialog(set);

  expect(screen.queryByRole("button", { name: "Excluir Escore de fadiga" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Editar Escore de fadiga" }));

  const form = screen.getByRole("dialog", { name: "Editar parâmetro" });
  expect(within(form).getByLabelText("Unidade")).toBeDisabled();
  expect(within(form).getByLabelText("Casas decimais")).toBeDisabled();
  expect(within(form).getByText(/Este parâmetro já tem medições/)).toBeInTheDocument();
  expect(within(form).getByLabelText("Valor máximo aceito")).toHaveValue("52");

  await user.clear(within(form).getByLabelText("Nome"));
  await user.type(within(form).getByLabelText("Nome"), "Fadiga (FACIT)");
  await user.clear(within(form).getByLabelText("Valor máximo aceito"));
  await user.type(within(form).getByLabelText("Valor máximo aceito"), "60");
  await user.click(within(form).getByRole("button", { name: "Salvar parâmetro" }));

  expect(lastCall()).toEqual({
    path: "/assessments/parameters/c-1",
    method: "PUT",
    body: { name: "Fadiga (FACIT)", unit: "pts", decimals: 0, min: 0, max: 60, favorable: "None" },
  });
  await waitFor(() => expect(names("Em uso").at(-1)).toBe("Fadiga (FACIT)"));
});

test("excluir um parâmetro criado sem medição chama a exclusão", async () => {
  const user = userEvent.setup();
  const unused = customParameter("c-2", "Escore temporário", "pts");
  requestMock.mockResolvedValueOnce(defaultSet());
  renderDialog(defaultSet({ inUse: [...defaultSet().inUse, unused] }));

  await user.click(screen.getByRole("button", { name: "Excluir Escore temporário" }));

  expect(lastCall()).toMatchObject({ path: "/assessments/parameters/c-2", method: "DELETE" });
  await waitFor(() => expect(names("Em uso")).not.toContain("Escore temporário"));
  expect(screen.getByRole("button", { name: "Criar parâmetro" })).toHaveFocus();
});

test("recusa da API aparece na lista e nada muda", async () => {
  const user = userEvent.setup();
  requestMock.mockRejectedValueOnce(new ApiError("Mantenha ao menos um parâmetro em uso.", 400));
  renderDialog(defaultSet({ inUse: [catalog.Peso, catalog.Imc], hidden: defaultSet().inUse.slice(3) }));

  await user.click(screen.getByRole("button", { name: "Ocultar Peso" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Mantenha ao menos um parâmetro em uso.");
  expect(names("Em uso")).toEqual(["Peso", "IMC"]);
});

test("recusa da API ao salvar fica no formulário, com o que foi digitado", async () => {
  const user = userEvent.setup();
  requestMock.mockRejectedValueOnce(new ApiError("Você já criou 30 parâmetros, que é o limite.", 409));
  renderDialog();

  await user.click(screen.getByRole("button", { name: "Criar parâmetro" }));
  await user.type(screen.getByLabelText("Nome"), "Escore novo");
  await user.type(screen.getByLabelText("Unidade"), "pts");
  await user.click(screen.getByRole("button", { name: "Salvar parâmetro" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Você já criou 30 parâmetros");
  expect(screen.getByLabelText("Nome")).toHaveValue("Escore novo");

  await user.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(screen.getByRole("dialog", { name: "Parâmetros da avaliação" })).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("Concluir e o fechar pedem o fechamento", async () => {
  const user = userEvent.setup();
  renderDialog();

  await user.click(screen.getByRole("button", { name: "Concluir" }));
  await user.click(screen.getByRole("button", { name: "Fechar parâmetros" }));

  expect(closeMock).toHaveBeenCalledTimes(2);
});
