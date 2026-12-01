import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  Appointment,
  Clinic,
  DoctorSchedule,
  DoctorScheduleBlock,
} from "../../api/types";
import { DoctorAbsencesPanel } from "./DoctorAbsencesPanel";

const doctorId = "20000000-0000-4000-8000-000000000001";
let requestMock = vi.fn();

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ request: requestMock, session: { userId: doctorId } }),
}));

const clinic = { id: "clinic-1", name: "Clínica Vital", timeZoneId: "America/Sao_Paulo" } as Clinic;

function fullDay(id: string, date: string, reason: string | null = null): DoctorScheduleBlock {
  return { id, date, startLocal: null, endLocal: null, reason };
}

/** API com estado: o que é bloqueado ou liberado aparece na consulta seguinte da grade. */
function mockApi({
  blocks: seed = [],
  appointments = [],
}: { blocks?: DoctorScheduleBlock[]; appointments?: Appointment[] } = {}) {
  const blocks = [...seed];
  const posted: unknown[] = [];
  const postedRanges: unknown[] = [];
  const deleted: string[] = [];
  const releasedRanges: string[] = [];
  const nextDate = (value: string) =>
    new Date(Date.parse(`${value}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  requestMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === "/clinics/current") return clinic;
    if (path.startsWith("/appointments?")) return appointments;
    if (path === `/doctors/${doctorId}/schedule`) {
      return {
        doctorUserId: doctorId,
        slotDurationMinutes: 60,
        // Segunda a sexta, manhã e tarde.
        intervals: (["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] as const).flatMap(
          (dayOfWeek) => [
            { id: `${dayOfWeek}-m`, dayOfWeek, startLocal: "08:00:00", endLocal: "12:00:00" },
            { id: `${dayOfWeek}-t`, dayOfWeek, startLocal: "14:00:00", endLocal: "18:00:00" },
          ],
        ),
        blocks: [...blocks],
      } satisfies DoctorSchedule;
    }
    if (path === `/doctors/${doctorId}/schedule/blocks` && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as {
        date: string;
        reason: string | null;
        startLocal?: string;
        endLocal?: string;
      };
      posted.push(body);
      const created: DoctorScheduleBlock = {
        id: `block-${blocks.length + 1}`,
        date: body.date,
        startLocal: body.startLocal ? `${body.startLocal}:00` : null,
        endLocal: body.endLocal ? `${body.endLocal}:00` : null,
        reason: body.reason,
      };
      blocks.push(created);
      return created;
    }
    if (path === `/doctors/${doctorId}/schedule/blocks/range` && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as {
        fromDate: string;
        untilDate: string;
        reason: string | null;
      };
      postedRanges.push(body);
      const created: DoctorScheduleBlock[] = [];
      for (let date = body.fromDate; date <= body.untilDate; date = nextDate(date)) {
        if (blocks.some((block) => block.date === date)) continue;
        const block = fullDay(`block-${blocks.length + 1}`, date, body.reason);
        blocks.push(block);
        created.push(block);
      }
      return { blocks: created, skippedDates: [] };
    }
    const rangeRemoval = /\/schedule\/blocks\/range\?from=([\d-]+)&to=([\d-]+)$/.exec(path);
    if (rangeRemoval && init?.method === "DELETE") {
      const [, from, to] = rangeRemoval;
      releasedRanges.push(`${from}..${to}`);
      for (let index = blocks.length - 1; index >= 0; index -= 1) {
        const block = blocks[index];
        if (!block.startLocal && block.date >= from && block.date <= to) blocks.splice(index, 1);
      }
      return undefined;
    }
    const removal = /\/schedule\/blocks\/([^/?]+)$/.exec(path);
    if (removal && init?.method === "DELETE") {
      deleted.push(removal[1]);
      blocks.splice(blocks.findIndex((block) => block.id === removal[1]), 1);
      return undefined;
    }
    throw new Error(`Unexpected request: ${path}`);
  });
  return { posted, postedRanges, deleted, releasedRanges };
}

function renderPanel(own = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <DoctorAbsencesPanel doctorId={doctorId} own={own} />
    </QueryClientProvider>,
  );
}

async function openBlockPopover(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Bloquear" }));
  return screen.getByRole("dialog", { name: /^Bloquear/ });
}

beforeEach(() => {
  // Sábado, 08/08/2099, ao meio-dia em São Paulo: o próximo dia de atendimento é a segunda.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2099-08-08T15:00:00Z"));
  window.history.replaceState({}, "", "/app/configuracoes/perfil/disponibilidade");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("lista as próximas ausências como os chips da Agenda, com o motivo e o caminho para o dia", async () => {
  mockApi({
    blocks: [
      fullDay("f2", "2099-08-21", "Férias"),
      fullDay("f1", "2099-08-20", "Férias"),
      { id: "tarde", date: "2099-08-12", startLocal: "14:00:00", endLocal: "18:00:00", reason: null },
      // Passado: fica de fora.
      fullDay("antigo", "2099-08-01", "Folga"),
    ],
  });
  renderPanel();

  const list = await screen.findByRole("list", { name: "Próximas ausências" });
  expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "12/08 · 14:00–18:00Ver na AgendaLiberar",
    "20/08–21/08 · Dia inteiro · FériasVer na AgendaLiberar",
  ]);
  expect(
    within(list).getByRole("link", { name: "Ver na Agenda: De 20/08 a 21/08, dia inteiro, Férias" }),
  ).toHaveAttribute("href", `/app/agenda?date=2099-08-20&doctorId=${doctorId}`);
  expect(
    screen.getByText(/Dias e períodos em que você não atende nesta clínica\./),
  ).toBeVisible();
});

test("sem ausências futuras mostra o vazio e fala do médico no perfil dele em Equipe", async () => {
  mockApi();
  renderPanel(false);

  expect(await screen.findByText("Nenhuma ausência futura.")).toBeVisible();
  expect(
    screen.getByText(/Dias e períodos em que o médico não atende nesta clínica\./),
  ).toBeVisible();
});

test("bloqueia um período pelo campo Dia e pela data final, e a lista passa a mostrá-lo", async () => {
  const { postedRanges } = mockApi({
    appointments: [
      {
        id: "a1",
        patientId: "p1",
        patientName: "Marina Oliveira",
        doctorUserId: doctorId,
        startUtc: "2099-08-18T12:00:00Z",
        endUtc: "2099-08-18T12:30:00Z",
        type: "InPerson",
        status: "Confirmed",
        notes: null,
        createdAtUtc: "2099-08-01T12:00:00Z",
      },
    ],
  });
  const user = userEvent.setup();
  renderPanel();

  // O dia sugerido é o próximo de atendimento: sábado vira a segunda, 10/08.
  const dialog = await openBlockPopover(user);
  expect(dialog).toHaveAccessibleName("Bloquear 10/08/2099");
  expect(within(dialog).getByLabelText("Dia")).toHaveValue("2099-08-10");
  expect(within(dialog).queryByText(/botão direito/)).not.toBeInTheDocument();

  fireEvent.change(within(dialog).getByLabelText("Dia"), { target: { value: "2099-08-17" } });
  expect(dialog).toHaveAccessibleName("Bloquear 17/08/2099");
  fireEvent.change(within(dialog).getByLabelText("Até (opcional)"), {
    target: { value: "2099-08-21" },
  });
  await user.type(within(dialog).getByLabelText("Motivo (opcional)"), "Congresso");
  expect(
    await within(dialog).findByText(
      "1 consulta marcada neste período continua na agenda. Remarque ou cancele com o paciente.",
    ),
  ).toBeVisible();
  await user.click(within(dialog).getByRole("button", { name: "Bloquear 5 dias" }));

  await waitFor(() =>
    expect(postedRanges).toEqual([
      { fromDate: "2099-08-17", untilDate: "2099-08-21", reason: "Congresso" },
    ]),
  );
  const list = await screen.findByRole("list", { name: "Próximas ausências" });
  expect(await within(list).findByText("17/08–21/08 · Dia inteiro")).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("bloqueia só a manhã de um dia escolhido no campo Dia", async () => {
  const { posted } = mockApi();
  const user = userEvent.setup();
  renderPanel();

  const dialog = await openBlockPopover(user);
  fireEvent.change(within(dialog).getByLabelText("Dia"), { target: { value: "2099-08-13" } });
  await user.click(within(dialog).getByRole("radio", { name: /Manhã/ }));
  await user.click(within(dialog).getByRole("button", { name: "Bloquear manhã" }));

  await waitFor(() =>
    expect(posted).toEqual([
      { date: "2099-08-13", reason: null, startLocal: "08:00", endLocal: "12:00" },
    ]),
  );
  expect(await screen.findByText("13/08 · 08:00–12:00")).toBeVisible();
});

test("dia sem atendimento, já bloqueado ou no passado não pode ser bloqueado sozinho", async () => {
  mockApi({ blocks: [fullDay("folga", "2099-08-11", "Folga")] });
  const user = userEvent.setup();
  renderPanel();

  const dialog = await openBlockPopover(user);
  const dayField = within(dialog).getByLabelText("Dia");

  // Domingo.
  fireEvent.change(dayField, { target: { value: "2099-08-09" } });
  expect(within(dialog).getByRole("alert")).toHaveTextContent(
    "Não há atendimento neste dia. Para bloquear vários dias, preencha a data final.",
  );
  expect(within(dialog).getByRole("button", { name: "Escolha o que bloquear" })).toBeDisabled();

  fireEvent.change(dayField, { target: { value: "2099-08-11" } });
  expect(within(dialog).getByRole("alert")).toHaveTextContent(
    "Este dia já está bloqueado por inteiro.",
  );

  fireEvent.change(dayField, { target: { value: "2099-08-07" } });
  expect(within(dialog).getByRole("alert")).toHaveTextContent(
    "O dia do bloqueio não pode ser anterior a hoje.",
  );

  // Com data final, o domingo pode começar o período: os dias inteiros entram todos.
  fireEvent.change(dayField, { target: { value: "2099-08-09" } });
  fireEvent.change(within(dialog).getByLabelText("Até (opcional)"), {
    target: { value: "2099-08-12" },
  });
  expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Bloquear 3 dias" })).toBeEnabled();
});

test("Liberar remove o período inteiro de uma vez, ou o bloqueio único da linha", async () => {
  const { deleted, releasedRanges } = mockApi({
    blocks: [
      fullDay("f1", "2099-08-20", "Férias"),
      fullDay("f2", "2099-08-21", "Férias"),
      { id: "tarde", date: "2099-08-12", startLocal: "14:00:00", endLocal: "18:00:00", reason: null },
    ],
  });
  const user = userEvent.setup();
  renderPanel();

  await user.click(
    await screen.findByRole("button", {
      name: "Liberar ausência: De 20/08 a 21/08, dia inteiro, Férias",
    }),
  );
  await waitFor(() => expect(releasedRanges).toEqual(["2099-08-20..2099-08-21"]));
  await waitFor(() =>
    expect(screen.queryByText("20/08–21/08 · Dia inteiro")).not.toBeInTheDocument(),
  );

  await user.click(screen.getByRole("button", { name: "Liberar ausência: 12/08, 14:00–18:00" }));
  await waitFor(() => expect(deleted).toEqual(["tarde"]));
  expect(await screen.findByText("Nenhuma ausência futura.")).toBeVisible();
});
