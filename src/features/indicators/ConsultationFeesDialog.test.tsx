import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../api/client";
import type { ConsultationFees } from "../../api/types";
import { ConsultationFeesDialog, type FeeDoctorOption } from "./ConsultationFeesDialog";

const clinicId = "11111111-1111-1111-1111-111111111111";
const marina: FeeDoctorOption = {
  userId: "user-1",
  userClinicId: "membership-1",
  name: "Dra. Marina Lopes",
};
const andre: FeeDoctorOption = {
  userId: "user-2",
  userClinicId: "membership-2",
  name: "Dr. André Costa",
};

let fees: Record<string, ConsultationFees>;
const requestMock = vi.fn();
const onClose = vi.fn();

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ session: { clinicId, userId: "user-1" }, request: requestMock }),
}));

function callsTo(method: string) {
  return requestMock.mock.calls.filter(([, init]) => (init?.method ?? "GET") === method);
}

function renderDialog(doctors: FeeDoctorOption[] = [marina], initialDoctorId?: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <ConsultationFeesDialog doctors={doctors} initialDoctorId={initialDoctorId} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { invalidate };
}

beforeEach(() => {
  onClose.mockReset();
  fees = {
    "user-1": {
      doctorUserId: "user-1",
      privateAmount: 380,
      plans: [{ healthcarePlanId: "plan-unimed", amount: 150.5 }],
      unpricedCompleted: 4,
    },
    "user-2": { doctorUserId: "user-2", privateAmount: null, plans: [], unpricedCompleted: 0 },
  };
  requestMock.mockReset();
  requestMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/healthcare-plans") {
      return [
        { id: "plan-amil", name: "Amil" },
        { id: "plan-unimed", name: "Unimed" },
      ];
    }
    const plans = path.match(/\/members\/(membership-\d)\/healthcare-plans$/);
    if (plans) {
      return {
        userClinicId: plans[1],
        mode: "Custom",
        healthcarePlanIds: plans[1] === "membership-1" ? ["plan-amil", "plan-unimed"] : [],
      };
    }
    const apply = path.match(/^\/doctors\/(user-\d)\/consultation-fees\/apply$/);
    if (apply && init?.method === "POST") {
      fees[apply[1]] = { ...fees[apply[1]], unpricedCompleted: 1 };
      return { applied: 3, unpricedCompleted: 1 };
    }
    const table = path.match(/^\/doctors\/(user-\d)\/consultation-fees$/);
    if (table && init?.method === "PUT") {
      const body = JSON.parse(String(init.body));
      fees[table[1]] = { ...fees[table[1]], ...body };
      return fees[table[1]];
    }
    if (table) return fees[table[1]];
    throw new Error(`Rota sem mock: ${path}`);
  });
});

test("abre com a tabela salva: particular e um campo por convênio que o médico atende", async () => {
  renderDialog();

  expect(await screen.findByLabelText("Consulta particular (R$)")).toHaveValue("380,00");
  const plans = screen.getByRole("group", { name: "Convênios (R$ por consulta)" });
  expect(within(plans).getByLabelText("Amil")).toHaveValue("");
  expect(within(plans).getByLabelText("Unimed")).toHaveValue("150,50");
  expect(screen.queryByLabelText("Médico")).not.toBeInTheDocument();
  expect(requestMock).toHaveBeenCalledWith(
    `/clinics/${clinicId}/members/membership-1/healthcare-plans`,
  );
});

test("salvar envia a tabela inteira em números e confirma", async () => {
  const user = userEvent.setup();
  const { invalidate } = renderDialog();

  const privateField = await screen.findByLabelText("Consulta particular (R$)");
  await user.clear(privateField);
  await user.type(privateField, "1.250,5");
  await user.type(screen.getByLabelText("Amil"), "120");
  await user.clear(screen.getByLabelText("Unimed"));
  await user.click(screen.getByRole("button", { name: "Salvar valores" }));

  expect(await screen.findByText(/Valores salvos\./)).toBeVisible();
  const [[path, init]] = callsTo("PUT");
  expect(path).toBe("/doctors/user-1/consultation-fees");
  expect(JSON.parse(String(init.body))).toEqual({
    privateAmount: 1250.5,
    plans: [{ healthcarePlanId: "plan-amil", amount: 120 }],
  });
  // O formulário volta da resposta, já no formato do campo.
  await waitFor(() => expect(screen.getByLabelText("Consulta particular (R$)")).toHaveValue("1250,50"));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["indicators"] });
});

test("valor inválido aponta o campo e não chama a API", async () => {
  const user = userEvent.setup();
  renderDialog();

  await user.type(await screen.findByLabelText("Amil"), "cento e vinte");
  await user.click(screen.getByRole("button", { name: "Salvar valores" }));

  const field = screen.getByLabelText("Amil");
  await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"));
  expect(
    screen.getByText("Informe um valor em reais de 0,00 a 999.999,99, como 380,00."),
  ).toBeVisible();
  expect(callsTo("PUT")).toHaveLength(0);
});

test("aplica a tabela às consultas sem valor e diz quantas ficaram de fora", async () => {
  const user = userEvent.setup();
  const { invalidate } = renderDialog();

  expect(await screen.findByText("4 consultas realizadas estão sem valor.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Aplicar às 4 consultas sem valor" }));

  expect(
    await screen.findByText(
      "Valor aplicado a 3 consultas. 1 consulta continua sem valor: a tabela não tem o valor da origem delas.",
    ),
  ).toBeVisible();
  expect(callsTo("POST").map(([path]) => path)).toEqual(["/doctors/user-1/consultation-fees/apply"]);
  expect(screen.getByRole("button", { name: "Aplicar à consulta sem valor" })).toBeEnabled();
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["indicators"] });
});

test("com alteração não salva, aplicar espera o salvar", async () => {
  const user = userEvent.setup();
  renderDialog();

  await user.type(await screen.findByLabelText("Amil"), "120");

  expect(screen.getByRole("button", { name: "Aplicar às 4 consultas sem valor" })).toBeDisabled();
  expect(screen.getByText("Salve os valores antes de aplicar.")).toBeVisible();
});

test("tabela sem nenhum valor não oferece aplicar o que não existe", async () => {
  fees["user-1"] = { doctorUserId: "user-1", privateAmount: null, plans: [], unpricedCompleted: 2 };
  renderDialog();

  expect(
    await screen.findByRole("button", { name: "Aplicar às 2 consultas sem valor" }),
  ).toBeDisabled();
});

test("administração escolhe o médico no próprio diálogo", async () => {
  const user = userEvent.setup();
  renderDialog([marina, andre]);

  const select = screen.getByLabelText("Médico");
  expect(select).toHaveValue("");
  expect(screen.getByText("Escolha um médico para ver e definir os valores dele.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Salvar valores" })).toBeDisabled();

  await user.selectOptions(select, "Dr. André Costa");

  expect(await screen.findByLabelText("Consulta particular (R$)")).toHaveValue("");
  expect(screen.getByText("Este médico não atende convênios nesta clínica.")).toBeVisible();
  expect(requestMock).toHaveBeenCalledWith("/doctors/user-2/consultation-fees");

  // Trocar de médico troca a tabela em edição.
  await user.selectOptions(select, "Dra. Marina Lopes");
  await waitFor(() => expect(screen.getByLabelText("Consulta particular (R$)")).toHaveValue("380,00"));
});

test("já abre no médico escolhido na tela", async () => {
  renderDialog([marina, andre], "user-1");

  expect(screen.getByLabelText("Médico")).toHaveValue("user-1");
  expect(await screen.findByLabelText("Consulta particular (R$)")).toHaveValue("380,00");
});

test("erro ao salvar mostra a mensagem da API e mantém o que foi digitado", async () => {
  const user = userEvent.setup();
  renderDialog();
  const privateField = await screen.findByLabelText("Consulta particular (R$)");
  requestMock.mockImplementationOnce(async () => {
    throw new ApiError("Você não pode definir os valores deste médico.", 403);
  });

  await user.clear(privateField);
  await user.type(privateField, "400");
  await user.click(screen.getByRole("button", { name: "Salvar valores" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Você não pode definir os valores deste médico.",
  );
  expect(privateField).toHaveValue("400");
});

test("fechar devolve o controle a quem abriu", async () => {
  const user = userEvent.setup();
  renderDialog();
  await screen.findByLabelText("Consulta particular (R$)");

  await user.click(screen.getByRole("button", { name: "Fechar" }));

  expect(onClose).toHaveBeenCalled();
});
