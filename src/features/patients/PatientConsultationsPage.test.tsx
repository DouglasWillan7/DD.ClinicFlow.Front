import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../api/client";
import type { ConsultationRecord, Patient, PatientConsultation } from "../../api/types";
import { PatientConsultationsPage } from "./PatientConsultationsPage";

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    request: requestMock,
    session: { userClinicId: "uc-helena", clinicRole: "Doctor", isAdmin: false, roles: ["Doctor"] },
  }),
}));
vi.mock("../patient-actions/ClinicalAccessEmailAction", () => ({
  ClinicalAccessEmailAction: () => <button type="button">Enviar autorização</button>,
}));

const patient: Patient = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  documentCountryCode: "BR",
  documentType: "CPF",
  document: "52998224725",
  medicalRecordNumber: 48213,
  bloodType: null,
  sexForClinicalUse: null,
  name: "Mariana Costa Ribeiro",
  phone: "+5511900001234",
  email: null,
  birthDate: "1988-03-12",
  notes: null,
  isActive: true,
  createdAtUtc: "2025-01-01T12:00:00Z",
};

function consultation(overrides: Partial<PatientConsultation>): PatientConsultation {
  return {
    appointmentId: "00000000-0000-4000-8000-000000000000",
    patientId: patient.id,
    doctorUserId: "helena",
    doctorName: "Dra. Helena Duarte",
    isOwn: true,
    startUtc: "2026-11-29T17:00:00Z",
    endUtc: "2026-11-29T17:30:00Z",
    type: "InPerson",
    status: "Confirmed",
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

const confirmedId = "11111111-1111-4111-8111-111111111111";
const awaitingId = "22222222-2222-4222-8222-222222222222";
const colleagueId = "33333333-3333-4333-8333-333333333333";
const cancelledId = "44444444-4444-4444-8444-444444444444";

const items: PatientConsultation[] = [
  consultation({ appointmentId: awaitingId, status: "AwaitingPatientAction", type: "Teleconsultation", startUtc: "2026-12-15T12:30:00Z", endUtc: "2026-12-15T13:00:00Z" }),
  consultation({
    appointmentId: confirmedId,
    startUtc: "2026-12-01T17:00:00Z",
    endUtc: "2026-12-01T17:30:00Z",
    schedulingNotes: "Retorno para mostrar os exames de sangue.",
    checkInAtUtc: "2026-12-01T16:52:00Z",
  }),
  consultation({ appointmentId: cancelledId, status: "Cancelled", startUtc: "2026-11-03T12:00:00Z", endUtc: "2026-11-03T12:30:00Z" }),
  consultation({
    appointmentId: colleagueId,
    doctorUserId: "rafael",
    doctorName: "Dr. Rafael Moura",
    isOwn: false,
    status: "Completed",
    startUtc: "2026-10-22T19:00:00Z",
    endUtc: "2026-10-22T19:20:00Z",
    actualStartUtc: "2026-10-22T19:02:00Z",
    actualEndUtc: "2026-10-22T19:19:00Z",
    hasTranscript: true,
    hasManualRecord: true,
    savedPointsCount: 1,
    notesCount: 1,
  }),
];

const colleagueRecord: ConsultationRecord = {
  appointmentId: colleagueId,
  manualText: "Queixa: queimação depois das refeições há 2 meses.\nNega perda de peso e disfagia.",
  manualTextUpdatedAtUtc: "2026-10-22T19:15:00Z",
  notes: [{
    id: "note-public",
    authorUserId: "rafael",
    visibility: "Public",
    text: "Encaminhada para gastroenterologia.",
    addedAfterCompletion: false,
    createdAtUtc: "2026-10-22T19:18:00Z",
    updatedAtUtc: null,
    canEdit: false,
  }],
  capabilities: { canEditRecord: false, canAddNotes: false },
};

let listResponse: () => Promise<unknown>;

beforeEach(() => {
  // As consultas têm data fixa (29/11 a 15/12/2026) e a tela escreve "Hoje" no dia corrente:
  // sem travar o relógio, os testes quebram no dia em que uma delas vira "hoje". Só o Date é
  // simulado, para não interferir nas esperas da Testing Library.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
  requestMock.mockReset();
  listResponse = () => Promise.resolve({ items });
  requestMock.mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (path === `/patients/${patient.id}`) return patient;
    if (path === "/clinics/current") return { id: "clinic-1", timeZoneId: "America/Sao_Paulo" };
    if (path === `/consultations/patients/${patient.id}`) return listResponse();
    if (path === `/consultations/${colleagueId}/record`) return colleagueRecord;
    if (path === `/consultations/${colleagueId}/transcription`) {
      return {
        session: null,
        segments: [{
          id: "s1", sequence: 1, providerStreamNumber: 1, providerSpeakerTag: 0,
          speakerRole: "Patient", startTimeMs: 9_000, endTimeMs: 12_000,
          text: "Faz uns dois meses que eu sinto queimação.",
        }],
      };
    }
    if (path === `/consultations/${colleagueId}/important-points`) {
      return {
        sessionId: "session", processingStatus: "Available", waitingForSpeakerCount: 0, updatedAtUtc: null,
        points: [
          {
            id: "p1", category: "Symptom", generatedText: "Queimação", reviewedText: null,
            displayText: "Queimação depois das refeições há 2 meses.", status: "Saved", version: 2,
            firstEvidenceStartTimeMs: 9_000, evidence: [],
          },
          {
            id: "p2", category: "Medication", generatedText: "Omeprazol", reviewedText: null,
            displayText: "Omeprazol 20 mg em jejum.", status: "Saved", version: 2,
            firstEvidenceStartTimeMs: 20_000, evidence: [],
          },
          {
            id: "p3", category: "Symptom", generatedText: "Azia", reviewedText: null,
            displayText: "Azia que piora ao deitar.", status: "Saved", version: 2,
            firstEvidenceStartTimeMs: 31_000, evidence: [],
          },
        ],
      };
    }
    if (path === `/appointments/${confirmedId}/start` && method === "POST") {
      return { id: confirmedId, patientId: patient.id, status: "InProgress" };
    }
    throw new Error(`rota inesperada: ${method} ${path}`);
  });
});

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(window, "matchMedia");
});

/** Simula a largura de celular: lista e detalhe deixam de caber lado a lado. */
function useNarrowScreen() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
}

function renderPage(query = "") {
  window.history.replaceState({}, "", `/app/pacientes/${patient.id}/atendimentos${query}`);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PatientConsultationsPage patientId={patient.id} />
    </QueryClientProvider>,
  );
}

test("separa as consultas em aberto das anteriores e identifica o atendimento do colega", async () => {
  renderPage();

  expect(await screen.findByText("4 atendimentos")).toBeVisible();
  expect(screen.getByRole("link", { name: "Atendimentos" })).toHaveAttribute("aria-current", "page");
  const open = within(screen.getByRole("list", { name: "Em aberto" })).getAllByRole("button");
  const past = within(screen.getByRole("list", { name: "Anteriores" })).getAllByRole("button");
  // A consulta mais próxima vem primeiro; anteriores da mais recente para a mais antiga.
  expect(open.map((row) => row.textContent)).toEqual([
    expect.stringContaining("01/12/2026 · 14:00"),
    expect.stringContaining("15/12/2026 · 09:30"),
  ]);
  expect(open[1]).toHaveTextContent("Aguardando confirmação do paciente");
  expect(past[0]).toHaveTextContent("Cancelada");
  expect(past[1]).toHaveTextContent("Dr. Rafael Moura");
  expect(past[1]).toHaveTextContent("Realizada");
  // A linha diz o que ficou registrado; a consulta cancelada não tem o que dizer.
  expect(past[1]).toHaveTextContent("Transcrição");
  expect(past[1]).toHaveTextContent("Evolução");
  expect(past[1]).toHaveTextContent("1 ponto");
  expect(past[1]).toHaveTextContent("1 nota");
  expect(past[0]).not.toHaveTextContent("nota");
  expect(open[0]).toHaveTextContent("Chegou às 13:52");
  expect(open[0]).toHaveTextContent("Dra. Helena Duarte (você)");

  await userEvent.setup().click(screen.getByRole("button", { name: /Não realizados/ }));
  expect(screen.queryByRole("list", { name: "Em aberto" })).not.toBeInTheDocument();
  expect(within(screen.getByRole("list", { name: "Anteriores" })).getAllByRole("button")).toHaveLength(1);
});

test("com lista e detalhe lado a lado, já abre o último atendimento realizado sem mexer no link", async () => {
  renderPage();

  expect(await screen.findByText("Atendimento de Dr. Rafael Moura")).toBeVisible();
  expect(screen.getByRole("button", { name: /22\/10\/2026 · 16:00/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByText("Selecione um atendimento")).not.toBeInTheDocument();
  expect(window.location.search).toBe("");
});

test("no celular abre na lista e só mostra o detalhe do atendimento escolhido", async () => {
  useNarrowScreen();
  const user = userEvent.setup();
  renderPage();

  expect(await screen.findByText("4 atendimentos")).toBeVisible();
  expect(screen.queryByText("Atendimento de Dr. Rafael Moura")).not.toBeInTheDocument();
  // O jsdom não avalia media query e o CSS do teste deixa o botão com display none: sem nome
  // acessível, ele é buscado pelo texto e clicado com fireEvent.
  expect(screen.queryByText("Voltar aos atendimentos")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: /22\/10\/2026 · 16:00/ }));
  expect(await screen.findByText("Atendimento de Dr. Rafael Moura")).toBeVisible();
  expect(window.location.search).toBe(`?atendimento=${colleagueId}`);

  fireEvent.click(screen.getByText("Voltar aos atendimentos"));
  await waitFor(() => expect(screen.queryByText("Atendimento de Dr. Rafael Moura")).not.toBeInTheDocument());
  expect(window.location.search).toBe("");
});

test("inicia o atendimento da consulta confirmada e vai para a tela do atendimento", async () => {
  const user = userEvent.setup();
  renderPage(`?atendimento=${confirmedId}`);

  expect(await screen.findByText("Pronta para atender")).toBeVisible();
  expect(screen.getByText("Retorno para mostrar os exames de sangue.")).toBeVisible();
  const detail = screen.getByRole("region", { name: "01/12/2026 · 14:00" });
  expect(within(detail).getByText("Chegou às 13:52")).toBeVisible();
  // Médico e convênio sobem para o cabeçalho, junto do estado e da ação principal.
  expect(within(detail).getByText("Presencial · 30 min · Dra. Helena Duarte · Particular")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Iniciar atendimento" }));

  await waitFor(() =>
    expect(requestMock).toHaveBeenCalledWith(`/appointments/${confirmedId}/start`, { method: "POST" }),
  );
  await waitFor(() => expect(window.location.pathname).toBe(`/app/consultas/${confirmedId}`));
});

test("consulta aguardando o paciente explica por que não dá para iniciar", async () => {
  renderPage(`?atendimento=${awaitingId}`);

  expect(await screen.findByText("Ainda não dá para iniciar")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Iniciar atendimento" })).not.toBeInTheDocument();
});

test("atendimento de colega abre no resumo e separa evolução, transcrição e notas em abas, sem escrita", async () => {
  const user = userEvent.setup();
  renderPage(`?atendimento=${colleagueId}`);

  expect(await screen.findByText("Atendimento de Dr. Rafael Moura")).toBeVisible();
  const tabs = within(screen.getByRole("tablist", { name: "Partes do registro" })).getAllByRole("tab");
  expect(tabs.map((tab) => tab.textContent)).toEqual(["Resumo", "Evolução", "Transcrição", "Notas1"]);
  expect(tabs[0]).toHaveAttribute("aria-selected", "true");

  // Resumo: o tema do ponto em destaque, o começo da evolução e a última nota pública.
  const summary = screen.getByRole("tabpanel", { name: "Resumo" });
  expect(await within(summary).findByText("Queimação depois das refeições há 2 meses.")).toBeVisible();
  // O tema aparece uma vez só, com os dois pontos dele embaixo, mesmo falados em momentos diferentes.
  expect(within(summary).getAllByText("Sintoma")).toHaveLength(1);
  expect(within(within(summary).getByRole("list", { name: "Sintoma" })).getAllByRole("listitem").map((item) => item.textContent))
    .toEqual(["Queimação depois das refeições há 2 meses.", "Azia que piora ao deitar."]);
  expect(within(summary).getByRole("list", { name: "Medicação" })).toHaveTextContent("Omeprazol 20 mg em jejum.");
  expect(await within(summary).findByText("Queixa: queimação depois das refeições há 2 meses.")).toBeVisible();
  expect(within(summary).queryByText(/Nega perda de peso/)).not.toBeInTheDocument();
  expect(within(summary).getByText("Encaminhada para gastroenterologia.")).toBeVisible();

  await user.click(within(summary).getByRole("button", { name: "Ler evolução completa" }));
  expect(screen.getByRole("tabpanel", { name: "Evolução" })).toHaveTextContent("Nega perda de peso e disfagia.");

  await user.click(screen.getByRole("tab", { name: "Transcrição" }));
  const transcript = screen.getByRole("region", { name: "Transcrição do atendimento" });
  expect(transcript).toHaveTextContent("Mariana Costa Ribeiro");
  expect(transcript).toHaveTextContent("Faz uns dois meses que eu sinto queimação.");

  await user.click(screen.getByRole("tab", { name: /Notas/ }));
  const notes = screen.getByRole("list", { name: "Notas do atendimento" });
  expect(notes).toHaveTextContent("Encaminhada para gastroenterologia.");
  expect(notes).toHaveTextContent("Pública");
  expect(notes).toHaveTextContent("Dr. Rafael Moura");
  expect(screen.queryByRole("button", { name: "Adicionar nota" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Abrir atendimento" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Editar nota" })).not.toBeInTheDocument();
});

test("sem autorização do paciente mostra o aviso de acesso clínico", async () => {
  listResponse = () => Promise.reject(new ApiError("Usuário sem acesso clínico ao paciente.", 403));
  renderPage();

  expect(await screen.findByRole("heading", { name: "Acesso clínico pendente" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Atendimentos", level: 2 })).not.toBeInTheDocument();
});
