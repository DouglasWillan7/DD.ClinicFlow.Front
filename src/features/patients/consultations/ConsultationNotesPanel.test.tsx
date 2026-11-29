import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { ConsultationNote } from "../../../api/types";
import { ConsultationNotesPanel, type ConsultationNotesPanelProps } from "./ConsultationNotesPanel";

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }));

vi.mock("../../../auth/AuthProvider", () => ({
  useAuth: () => ({ request: requestMock }),
}));

const appointmentId = "55555555-5555-4555-8555-555555555555";

function note(overrides: Partial<ConsultationNote>): ConsultationNote {
  return {
    id: "n1",
    authorUserId: "helena",
    visibility: "Public",
    text: "Orientada a evitar anti-inflamatórios.",
    addedAfterCompletion: false,
    createdAtUtc: "2026-11-29T17:06:00Z",
    updatedAtUtc: null,
    canEdit: true,
    ...overrides,
  };
}

beforeEach(() => {
  requestMock.mockReset();
  requestMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/clinics/current") return { id: "clinic-1", timeZoneId: "America/Sao_Paulo" };
    if (path === `/consultations/${appointmentId}/notes` && init?.method === "POST") {
      return note({ id: "nova", ...JSON.parse(String(init.body)) });
    }
    if (path.startsWith(`/consultations/${appointmentId}/notes/`)) return undefined;
    throw new Error(`rota inesperada: ${init?.method ?? "GET"} ${path}`);
  });
});

function renderPanel(props: Partial<ConsultationNotesPanelProps> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ConsultationNotesPanel
        appointmentId={appointmentId}
        notes={[]}
        canAddNotes
        completed={false}
        order="newest"
        composer="open"
        {...props}
      />
    </QueryClientProvider>,
  );
}

test("adiciona uma nota privada e mantém a escolha para a próxima", async () => {
  const user = userEvent.setup();
  renderPanel();

  const field = screen.getByRole("textbox", { name: "Nova nota" });
  expect(screen.getByRole("button", { name: "Adicionar nota" })).toBeDisabled();
  expect(screen.getByRole("radio", { name: /Pública/ })).toBeChecked();
  await user.type(field, "Paciente trouxe o hemograma impresso.");
  await user.click(screen.getByRole("radio", { name: /Privada/ }));
  await user.click(screen.getByRole("button", { name: "Adicionar nota" }));

  await waitFor(() =>
    expect(requestMock).toHaveBeenCalledWith(`/consultations/${appointmentId}/notes`, {
      method: "POST",
      body: JSON.stringify({ text: "Paciente trouxe o hemograma impresso.", visibility: "Private" }),
    }),
  );
  await waitFor(() => expect(field).toHaveValue(""));
  expect(screen.getByRole("radio", { name: /Privada/ })).toBeChecked();
});

test("edita e exclui só as notas que ainda podem mudar", async () => {
  const user = userEvent.setup();
  renderPanel({
    notes: [
      note({ id: "editavel", text: "Pode mudar", createdAtUtc: "2026-11-29T17:10:00Z" }),
      note({ id: "fixa", text: "Já não muda", canEdit: false, visibility: "Private" }),
    ],
  });

  const list = screen.getByRole("list", { name: "Notas do atendimento" });
  expect(within(list).getAllByRole("button", { name: "Editar nota" })).toHaveLength(1);
  expect(within(list).getByText("Privada")).toBeVisible();

  await user.click(within(list).getByRole("button", { name: "Editar nota" }));
  const editor = screen.getByRole("textbox", { name: "Editar nota" });
  await user.clear(editor);
  await user.type(editor, "Mudou");
  await user.click(screen.getByRole("button", { name: "Salvar nota" }));
  await waitFor(() =>
    expect(requestMock).toHaveBeenCalledWith(`/consultations/${appointmentId}/notes/editavel`, {
      method: "PUT",
      body: JSON.stringify({ text: "Mudou", visibility: "Public" }),
    }),
  );

  await user.click(await within(list).findByRole("button", { name: "Excluir nota" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Excluir esta nota?");
  await user.click(screen.getByRole("button", { name: "Excluir" }));
  await waitFor(() =>
    expect(requestMock).toHaveBeenCalledWith(`/consultations/${appointmentId}/notes/editavel`, {
      method: "DELETE",
    }),
  );
});

test("depois de finalizado, a nota nova fica atrás de um botão e avisa que não muda mais", async () => {
  const user = userEvent.setup();
  renderPanel({
    completed: true,
    composer: "collapsed",
    order: "oldest",
    notes: [note({ id: "depois", addedAfterCompletion: true, canEdit: false, createdAtUtc: "2026-11-30T13:15:00Z" })],
  });

  expect(screen.getByText(/Acrescentada em 30\/11\/2026 às 10:15/)).toBeVisible();
  expect(screen.queryByRole("textbox", { name: "Nova nota" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Adicionar nota" }));
  expect(screen.getByRole("textbox", { name: "Nova nota" })).toBeVisible();
  expect(screen.getByText(/não pode ser editada depois/)).toBeVisible();
});
