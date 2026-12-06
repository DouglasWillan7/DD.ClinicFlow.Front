import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PropsWithChildren } from "react";
import { ApiError } from "../../api/client";
import type { AppointmentAttendancePublicView } from "../../api/types";
import { PublicAppointmentAttendancePage } from "./PublicAppointmentAttendancePage";

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock("../../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/client")>()),
  apiRequest,
}));

const reference = "opaque.reference-123";
const path = `/public/appointment-attendance/${reference}`;
const awaiting: AppointmentAttendancePublicView = {
  state: "AwaitingResponse",
  canConfirm: true,
  canDecline: true,
  clinicName: "Clínica Horizonte",
  doctorName: "Dra. Helena Costa",
  doctorSpecialty: "Cardiologia",
  scheduledStartUtc: "2026-12-11T13:00:00Z",
  scheduledEndUtc: "2026-12-11T13:30:00Z",
  timeZoneId: "America/Sao_Paulo",
  clinicAddress: "Av. Paulista, 1000 · São Paulo - SP",
  type: "InPerson",
};

function Harness({ children }: PropsWithChildren) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function renderPage() {
  return render(
    <Harness>
      <PublicAppointmentAttendancePage reference={reference} />
    </Harness>,
  );
}

beforeEach(() => {
  apiRequest.mockReset();
  apiRequest.mockResolvedValue(awaiting);
  window.history.replaceState({}, "", "/consulta/opaque");
});

test("mostra a consulta no fuso da clínica e pergunta se o paciente vem", async () => {
  renderPage();

  expect(
    await screen.findByRole("heading", { name: "Você vem à consulta?" }),
  ).toBeVisible();
  // 13:00 UTC é 10:00 em São Paulo, qualquer que seja o fuso de quem abre o link.
  expect(
    screen.getByText("sexta-feira, 11 de dezembro de 2026 às 10:00"),
  ).toBeVisible();
  expect(screen.getByText("Dra. Helena Costa · Cardiologia")).toBeVisible();
  expect(screen.getByText("Clínica Horizonte")).toBeVisible();
  expect(screen.getByText("Av. Paulista, 1000 · São Paulo - SP")).toBeVisible();
  expect(screen.getByRole("button", { name: "Confirmar presença" })).toBeEnabled();
  expect(
    screen.getByRole("button", { name: "Não poderei comparecer" }),
  ).toBeEnabled();
  expect(apiRequest).toHaveBeenCalledWith(path);
});

test("confirma a presença e passa a oferecer só o cancelamento", async () => {
  apiRequest
    .mockResolvedValueOnce(awaiting)
    .mockResolvedValueOnce({ status: "confirmed" })
    .mockResolvedValueOnce({ ...awaiting, state: "Confirmed", canConfirm: false });
  renderPage();

  await userEvent.click(
    await screen.findByRole("button", { name: "Confirmar presença" }),
  );

  expect(
    await screen.findByRole("status", { name: "Presença confirmada" }),
  ).toBeVisible();
  expect(apiRequest).toHaveBeenCalledWith(`${path}/confirm`, { method: "POST" });
  expect(
    screen.queryByRole("button", { name: "Confirmar presença" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Não poderei mais comparecer" }),
  ).toBeEnabled();
});

test("avisar que não vai pede uma segunda confirmação antes de cancelar", async () => {
  apiRequest
    .mockResolvedValueOnce(awaiting)
    .mockResolvedValueOnce({ status: "declined" })
    .mockResolvedValueOnce({
      ...awaiting,
      state: "Cancelled",
      canConfirm: false,
      canDecline: false,
    });
  renderPage();

  await userEvent.click(
    await screen.findByRole("button", { name: "Não poderei comparecer" }),
  );
  const confirmation = screen.getByRole("group", { name: "Confirmar cancelamento" });
  expect(within(confirmation).getByText(/o horário fica livre/)).toBeVisible();
  expect(apiRequest).toHaveBeenCalledTimes(1);

  await userEvent.click(
    within(confirmation).getByRole("button", { name: "Cancelar consulta" }),
  );

  expect(
    await screen.findByRole("status", { name: "Consulta cancelada" }),
  ).toBeVisible();
  expect(apiRequest).toHaveBeenCalledWith(`${path}/decline`, { method: "POST" });
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("o link Liberar este horário do e-mail já abre o pedido de cancelamento", async () => {
  window.history.replaceState({}, "", "/consulta/opaque#recusar");
  renderPage();

  const confirmation = await screen.findByRole("group", {
    name: "Confirmar cancelamento",
  });
  await userEvent.click(within(confirmation).getByRole("button", { name: "Voltar" }));

  expect(screen.getByRole("button", { name: "Confirmar presença" })).toBeEnabled();
  expect(apiRequest).toHaveBeenCalledTimes(1);
});

test("consulta que ainda espera a autorização só pode ser liberada por aqui", async () => {
  apiRequest.mockResolvedValue({ ...awaiting, canConfirm: false });
  renderPage();

  expect(await screen.findByRole("heading", { name: "Sua consulta" })).toBeVisible();
  expect(screen.getByText(/use o link do e-mail de confirmação/)).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Confirmar presença" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Não poderei comparecer" }),
  ).toBeEnabled();
});

test("teleconsulta não mostra endereço e consulta encerrada não aceita resposta", async () => {
  apiRequest.mockResolvedValue({
    ...awaiting,
    state: "Closed",
    canConfirm: false,
    canDecline: false,
    type: "Teleconsultation",
  });
  renderPage();

  expect(
    await screen.findByRole("status", { name: "Link encerrado" }),
  ).toBeVisible();
  expect(screen.getByText("Atendimento por teleconsulta")).toBeVisible();
  expect(screen.queryByText(/Av\. Paulista/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("link desconhecido ou de consulta remarcada mostra a orientação", async () => {
  apiRequest.mockRejectedValue(new ApiError("Not found", 404));
  renderPage();

  expect(
    await screen.findByRole("alert", { name: "Link indisponível" }),
  ).toBeVisible();
  expect(screen.getByText(/Se a consulta foi remarcada/)).toBeVisible();
});

test("resposta recusada pela API explica e recarrega o estado", async () => {
  apiRequest
    .mockResolvedValueOnce(awaiting)
    .mockRejectedValueOnce(new ApiError("Conflict", 409))
    .mockResolvedValueOnce({
      ...awaiting,
      state: "Closed",
      canConfirm: false,
      canDecline: false,
    });
  renderPage();

  await userEvent.click(
    await screen.findByRole("button", { name: "Confirmar presença" }),
  );

  expect(
    await screen.findByText(
      "Esta consulta não aceita mais essa resposta. Fale com a clínica.",
    ),
  ).toBeVisible();
  expect(
    await screen.findByRole("status", { name: "Link encerrado" }),
  ).toBeVisible();
});
