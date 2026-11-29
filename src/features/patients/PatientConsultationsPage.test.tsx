import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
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
  }),
];

const colleagueRecord: ConsultationRecord = {
  appointmentId: colleagueId,
  manualText: "Queixa: queimação depois das refeições há 2 meses.",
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
        points: [{
          id: "p1", category: "Symptom", generatedText: "Queimação", reviewedText: null,
          displayText: "Queimação depois das refeições há 2 meses.", status: "Saved", version: 2,
          firstEvidenceStartTimeMs: 9_000, evidence: [],
        }],
      };
    }
    if (path === `/appointments/${confirmedId}/start` && method === "POST") {
      return { id: confirmedId, patientId: patient.id, status: "InProgress" };
    }
    throw new Error(`rota inesperada: ${method} ${path}`);
  });
});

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

  await userEvent.setup().click(screen.getByRole("button", { name: /Não realizados/ }));
  expect(screen.queryByRole("list", { name: "Em aberto" })).not.toBeInTheDocument();
  expect(within(screen.getByRole("list", { name: "Anteriores" })).getAllByRole("button")).toHaveLength(1);
});

test("inicia o atendimento da consulta confirmada e vai para a tela do atendimento", async () => {
  const user = userEvent.setup();
  renderPage(`?atendimento=${confirmedId}`);

  expect(await screen.findByText("Pronta para atender")).toBeVisible();
  expect(screen.getByText("Retorno para mostrar os exames de sangue.")).toBeVisible();
  expect(screen.getByText("Chegou às 13:52")).toBeVisible();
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

test("atendimento de colega mostra o registro, os pontos salvos e só as notas públicas, sem escrita", async () => {
  renderPage(`?atendimento=${colleagueId}`);

  expect(await screen.findByText("Atendimento de Dr. Rafael Moura")).toBeVisible();
  expect(await screen.findByText("Queixa: queimação depois das refeições há 2 meses.")).toBeVisible();
  const transcript = await screen.findByRole("region", { name: "Transcrição do atendimento" });
  expect(transcript).toHaveTextContent("Mariana Costa Ribeiro");
  expect(transcript).toHaveTextContent("Faz uns dois meses que eu sinto queimação.");
  expect(await screen.findByText("Queimação depois das refeições há 2 meses.")).toBeVisible();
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
