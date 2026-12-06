import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../api/client";
import type { Patient } from "../../api/types";
import { PatientExamsPage } from "./PatientExamsPage";
import { clinicalReportKeys } from "./exams/clinicalReportQueries";
import { comparisonPayload } from "./exams/examComparisonTestData";
import {
  examKeys,
  normalizePatientExamDetail,
  type PatientExamDetailTransport,
} from "./exams/examQueries";

const { requestMock, requestBlobMock, realtimeViewMock } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  requestBlobMock: vi.fn(),
  realtimeViewMock: vi.fn(() => "connected"),
}));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ request: requestMock, requestBlob: requestBlobMock }),
}));
vi.mock("../patient-actions/ClinicalAccessEmailAction", () => ({
  ClinicalAccessEmailAction: ({ patientId }: { patientId: string }) => (
    <button type="button">Enviar autorização de {patientId}</button>
  ),
}));
vi.mock("./exams/ExamRealtimeProvider", () => ({
  useExamRealtimeView: realtimeViewMock,
}));

const patient: Patient = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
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
const doctorUserId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const summaries = [
  { id: "11111111-1111-4111-8111-111111111111", patientId: patient.id, name: "Perfil lipídico", category: "Laboratorio", status: "EmRevisao", version: 2, hasDocument: true, averageConfidence: 0.92, createdAtUtc: "2026-08-09T10:00:00Z", updatedAtUtc: "2026-08-09T11:00:00Z" },
  { id: "22222222-2222-4222-8222-222222222222", patientId: patient.id, name: "Hemograma", category: "Laboratorio", status: "Pendente", version: 1, hasDocument: true, averageConfidence: null, createdAtUtc: "2026-08-09T09:00:00Z", updatedAtUtc: "2026-08-09T09:00:00Z" },
];

const capabilities = { canReprocess: false, canDiscardFailedExam: false, canDiscardExam: false, canOpenCorrection: false, canEditRevision: true, canClassify: false, canValidate: true };

function rawDetail(id = summaries[0].id, overrides: Record<string, unknown> = {}) {
  return {
    id,
    patientId: patient.id,
    doctorUserId,
    name: id === summaries[1].id ? "Hemograma" : "Perfil lipídico",
    category: "Laboratorio",
    status: "EmRevisao",
    version: 2,
    error: null,
    createdAtUtc: "2026-08-09T10:00:00Z",
    updatedAtUtc: "2026-08-09T11:00:00Z",
    processedAtUtc: "2026-08-09T11:00:00Z",
    cancelledByUserId: null,
    cancelledAtUtc: null,
    document: { fileName: "perfil.pdf", contentType: "application/pdf", sizeBytes: 2048, source: "Clinica", createdAtUtc: "2026-08-09T10:00:00Z", processingAttempts: 1 },
    activeRevision: null,
    draftRevision: { id: "revision-1", number: 1, status: "Rascunho", averageConfidence: 0.92, model: "model", correctionReason: null, createdByUserId: doctorUserId, createdAtUtc: "2026-08-09T10:00:00Z", lastEditedByUserId: null, updatedAtUtc: null, validatedByUserId: null, validatedAtUtc: null, structuredResults: [{ id: "result-1", order: 0, catalogCode: "LDL", name: "LDL", numericValue: 160, textValue: null, unit: "mg/dL", referenceText: "< 130", outOfRangeSuggestion: true, confidence: 0.92 }], narrativeSections: [], structuredFindings: [] },
    attemptsRemaining: 2,
    capabilities,
    ...overrides,
  };
}

function rawClinicalReport(overrides: Record<string, unknown> = {}) {
  return {
    id: summaries[0].id,
    patientId: patient.id,
    name: "Perfil lipídico",
    category: "Laboratório",
    version: 2,
    metadata: {
      collectedAtLocal: "2026-08-09T08:00:00",
      issuedOn: "2026-08-09",
      validatedAtUtc: "2026-08-09T14:30:00Z",
      requesterName: "Dra. Ana",
      requesterRegistration: "CRM-SP 123",
      validatorName: "Dr. Bruno",
    },
    document: { fileName: "perfil.pdf", sizeBytes: 2_048, source: "Clínica", pageCount: 2 },
    findings: [{ resultId: "result-1", name: "LDL", valueText: "160", unit: "mg/dL", referenceText: "< 130 mg/dL", referenceState: "elevado", deltaPercent: 20 }],
    structuredFindings: [],
    results: [{ id: "result-1", catalogCode: "LDL", name: "LDL", subtitle: null, numericValue: 160, valueText: "160", unit: "mg/dL", referenceText: "< 130 mg/dL", detailedReferenceText: null, referenceState: "elevado", confidence: 0.97, deltaPercent: 20, history: [] }],
    notes: [],
    capabilities: { canOpenDocument: true, canViewHistory: true, canOpenCorrection: true },
    ...overrides,
  };
}

function pagePayload(overrides: Record<string, unknown> = {}) {
  return { items: summaries, nextCursor: null, capabilities: { canAttachDocument: true }, ...overrides };
}

function defaultRequest(path: string, init?: RequestInit) {
  if (path === `/patients/${patient.id}`) return Promise.resolve(patient);
  if (path.startsWith(`/exams/patients/${patient.id}`) && (!init || init.method === undefined)) return Promise.resolve(pagePayload());
  if (path === "/exams/analysis-availability") return Promise.resolve({ available: true, reason: null });
  if (path.startsWith("/exams/") && (!init || init.method === undefined)) return Promise.resolve(rawDetail(path.split("/")[2]));
  return Promise.reject(new Error(`rota inesperada: ${path} ${init?.method ?? "GET"}`));
}

function renderPage(
  url = `/app/pacientes/${patient.id}/exames`,
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }),
) {
  window.history.replaceState({}, "", url);
  return { client, ...render(<QueryClientProvider client={client}><PatientExamsPage patientId={patient.id} /></QueryClientProvider>) };
}

beforeEach(() => {
  requestMock.mockReset();
  requestBlobMock.mockReset();
  realtimeViewMock.mockClear();
  requestMock.mockImplementation(defaultRequest);
  requestBlobMock.mockResolvedValue(new Blob(["%PDF-1.7\nfixture"], { type: "application/pdf" }));
});

test("carregamento inicial mostra o skeleton da tabela, ou o do exame quando o link já abre um", () => {
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/patients/${patient.id}`) return new Promise(() => undefined);
    return defaultRequest(path, init);
  });
  const view = renderPage();

  expect(screen.getByRole("status")).toHaveTextContent("Carregando paciente e exames");
  expect(screen.getByTestId("exam-list-initial-skeleton")).toBeInTheDocument();
  expect(screen.queryByTestId("exam-detail-initial-skeleton")).not.toBeInTheDocument();
  view.unmount();

  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);
  expect(screen.getByTestId("exam-detail-initial-skeleton")).toBeInTheDocument();
  expect(screen.queryByTestId("exam-list-initial-skeleton")).not.toBeInTheDocument();
});

test("a tabela lista os exames em largura total e não mostra exame até um ser aberto", async () => {
  renderPage();

  const table = await screen.findByRole("table", { name: "Exames" });
  expect(within(table).getAllByRole("rowheader").map((header) => header.textContent))
    .toEqual(["Perfil lipídico", "Hemograma"]);
  expect(screen.getByText("2 laudos")).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Navegação entre exames" })).not.toBeInTheDocument();
  expect(requestMock).not.toHaveBeenCalledWith(`/exams/${summaries[0].id}`);
});

test("abrir pela tabela troca a tabela pelo exame, com posição e vizinhos na ordem da tabela", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith("/exams/") && !path.startsWith("/exams/patients/") && path !== "/exams/analysis-availability" && !init?.method) {
      return Promise.resolve(rawDetail(path.split("/")[2], { status: "Processando", draftRevision: null, capabilities: { ...capabilities, canEditRevision: false, canValidate: false } }));
    }
    return defaultRequest(path, init);
  });
  renderPage();
  const entriesBefore = window.history.length;

  await user.click(await screen.findByRole("button", { name: "Perfil lipídico" }));

  await waitFor(() => expect(window.location.search).toBe(`?exame=${summaries[0].id}`));
  // Abrir entra no histórico: o Voltar do navegador devolve a tabela.
  expect(window.history.length).toBe(entriesBefore + 1);
  expect(await screen.findByRole("heading", { name: "Perfil lipídico" })).toBeInTheDocument();
  expect(screen.queryByRole("table", { name: "Exames" })).not.toBeInTheDocument();

  const pager = screen.getByRole("navigation", { name: "Navegação entre exames" });
  expect(within(pager).getByText("Exame 1 de 2")).toBeInTheDocument();
  expect(within(pager).getByRole("button", { name: "Exame anterior" })).toBeDisabled();

  await user.click(within(pager).getByRole("button", { name: "Próximo exame" }));
  await waitFor(() => expect(window.location.search).toBe(`?exame=${summaries[1].id}`));
  // Passar para o vizinho não empilha histórico.
  expect(window.history.length).toBe(entriesBefore + 1);
  expect(await screen.findByRole("heading", { name: "Hemograma" })).toBeInTheDocument();
  expect(within(pager).getByText("Exame 2 de 2")).toBeInTheDocument();
  expect(within(pager).getByRole("button", { name: "Próximo exame" })).toBeDisabled();

  await user.click(within(pager).getByRole("button", { name: "Voltar aos exames" }));
  await waitFor(() => expect(window.location.search).toBe(""));
  expect(await screen.findByRole("table", { name: "Exames" })).toBeInTheDocument();
});

test("exame aberto por link que não está na lista carregada fica sem posição nem vizinhos", async () => {
  const outsideId = "99999999-9999-4999-8999-999999999999";
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${outsideId}` && !init?.method) {
      return Promise.resolve(rawDetail(outsideId, { status: "Processando", draftRevision: null, capabilities: { ...capabilities, canEditRevision: false, canValidate: false } }));
    }
    return defaultRequest(path, init);
  });
  renderPage(`/app/pacientes/${patient.id}/exames?exame=${outsideId}`);

  expect(await screen.findByRole("heading", { name: "Perfil lipídico" })).toBeInTheDocument();
  const pager = screen.getByRole("navigation", { name: "Navegação entre exames" });
  expect(within(pager).getByRole("button", { name: "Voltar aos exames" })).toBeInTheDocument();
  expect(within(pager).queryByText(/^Exame \d/)).not.toBeInTheDocument();
  expect(within(pager).queryByRole("button", { name: "Próximo exame" })).not.toBeInTheDocument();
});

test("deep link de revisão abre o workspace focado e o documento autenticado", async () => {
  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);
  expect(await screen.findByRole("heading", { name: "Conferir dados extraídos" })).toBeInTheDocument();
  expect(screen.getByText("Em revisão")).toBeInTheDocument();
  expect(screen.getByLabelText("Resultado 1 — nome")).toHaveValue("LDL");
  expect(requestMock).toHaveBeenCalledWith(`/patients/${patient.id}`);
  expect(requestMock).toHaveBeenCalledWith(`/exams/${summaries[0].id}`);
  expect(requestBlobMock).toHaveBeenCalledWith(`/exams/${summaries[0].id}/document`);
  expect(requestMock).not.toHaveBeenCalledWith(`/exams/${summaries[0].id}/report`);
});

test("deep link validado consulta e renderiza somente o relatório clínico", async () => {
  const activeRevision = {
    ...rawDetail().draftRevision,
    status: "Validada",
    validatedByUserId: doctorUserId,
    validatedAtUtc: "2026-08-09T14:30:00Z",
  };
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${summaries[0].id}` && !init?.method) {
      return Promise.resolve(rawDetail(summaries[0].id, {
        status: "Validado",
        activeRevision,
        draftRevision: null,
        capabilities: { ...capabilities, canOpenCorrection: true },
      }));
    }
    if (path === `/exams/${summaries[0].id}/report` && !init?.method) {
      return Promise.resolve(rawClinicalReport());
    }
    return defaultRequest(path, init);
  });

  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}&origem=visao-geral`);

  expect(await screen.findByRole("table", { name: "Todos os resultados" })).toBeInTheDocument();
  expect(requestMock).toHaveBeenCalledWith(`/exams/${summaries[0].id}/report`);
  expect(screen.queryByText("Conclusão confirmada")).not.toBeInTheDocument();
  expect(screen.queryByText("Sugestão da IA")).not.toBeInTheDocument();
  expect(window.location.search).toBe(`?exame=${summaries[0].id}&origem=visao-geral`);
});

test("seleção validada inicia detalhe e relatório em paralelo a partir da lista", async () => {
  let resolveDetail: (value: PatientExamDetailTransport) => void = () => undefined;
  const detailPromise = new Promise<PatientExamDetailTransport>((resolve) => {
    resolveDetail = resolve;
  });
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith(`/exams/patients/${patient.id}`) && !init?.method) {
      return Promise.resolve(pagePayload({
        items: [{ ...summaries[0], status: "Validado" }, summaries[1]],
      }));
    }
    if (path === `/exams/${summaries[0].id}` && !init?.method) return detailPromise;
    if (path === `/exams/${summaries[0].id}/report` && !init?.method) return Promise.resolve(rawClinicalReport());
    return defaultRequest(path, init);
  });

  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);

  await waitFor(() => expect(requestMock).toHaveBeenCalledWith(`/exams/${summaries[0].id}/report`));
  resolveDetail(rawDetail(summaries[0].id, {
    status: "Validado",
    activeRevision: { ...rawDetail().draftRevision, status: "Validada" },
    draftRevision: null,
  }) as PatientExamDetailTransport);
  expect(await screen.findByRole("table", { name: "Todos os resultados" })).toBeInTheDocument();
});

test("primeira validação atualiza laudo e resumo já em cache sem remount ou foco", async () => {
  const user = userEvent.setup();
  const cachedReport = rawClinicalReport();
  const updatedReport = rawClinicalReport({
    version: 3,
    findings: [{ ...cachedReport.findings[0], valueText: "175" }],
    results: [{ ...cachedReport.results[0], numericValue: 175, valueText: "175" }],
  });
  let currentSummary = {
    latestReport: cachedReport,
    totalFindingCount: 1,
    structuredFindings: [],
    findings: cachedReport.findings,
    trends: [],
    latestCollectionDate: "2026-08-09T08:00:00",
    capabilities,
  };
  const updatedSummary = {
    ...currentSummary,
    latestReport: updatedReport,
    findings: updatedReport.findings,
  };
  const validatedDetailPayload = rawDetail(summaries[0].id, {
    status: "Validado",
    version: 4,
    activeRevision: {
      ...rawDetail().draftRevision,
      status: "Validada",
      validatedByUserId: doctorUserId,
      validatedAtUtc: "2026-08-09T14:30:00Z",
    },
    draftRevision: null,
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } } });
  await client.prefetchQuery({ queryKey: clinicalReportKeys.report(summaries[0].id), queryFn: async () => cachedReport });
  await client.prefetchQuery({ queryKey: clinicalReportKeys.summary(patient.id), queryFn: async () => currentSummary });

  let validated = false;
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${summaries[0].id}` && !init?.method) {
      if (!validated) return Promise.resolve(rawDetail());
      return Promise.resolve(rawDetail(summaries[0].id, {
        status: "Validado",
        version: 3,
        activeRevision: {
          ...rawDetail().draftRevision,
          status: "Validada",
          validatedByUserId: doctorUserId,
          validatedAtUtc: "2026-08-09T14:30:00Z",
        },
        draftRevision: null,
      }));
    }
    if (path === `/exams/${summaries[0].id}/revision` && init?.method === "PUT") {
      return Promise.resolve(rawDetail(summaries[0].id, { version: 3 }));
    }
    if (path === `/exams/${summaries[0].id}/validate` && init?.method === "POST") {
      validated = true;
      currentSummary = updatedSummary;
      return Promise.resolve(validatedDetailPayload);
    }
    if (path === `/exams/${summaries[0].id}/report` && !init?.method) return Promise.resolve(updatedReport);
    return defaultRequest(path, init);
  });

  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`, client);
  await user.click(await screen.findByRole("button", { name: "Confirmar restantes" }));
  await user.click(screen.getByRole("button", { name: "Validar laudo" }));

  expect(within(await screen.findByRole("table", { name: "Todos os resultados" })).getByText("175")).toBeInTheDocument();
  expect(client.getQueryData(examKeys.detail(summaries[0].id))).toEqual(
    normalizePatientExamDetail(validatedDetailPayload as PatientExamDetailTransport),
  );
  expect(requestMock.mock.calls.filter(([path, init]) =>
    path === `/exams/${summaries[0].id}` && !(init as RequestInit | undefined)?.method)).toHaveLength(1);
  await waitFor(() => expect(requestMock.mock.calls.filter(([path, init]) =>
    typeof path === "string" && path.startsWith(`/exams/patients/${patient.id}`) &&
    !(init as RequestInit | undefined)?.method).length).toBeGreaterThanOrEqual(2));
  await waitFor(() => expect(client.getQueryData(clinicalReportKeys.summary(patient.id))).toEqual(updatedSummary));
});

test("loading e falha do relatório validado aparecem junto do exame aberto", async () => {
  const activeRevision = {
    ...rawDetail().draftRevision,
    status: "Validada",
    validatedByUserId: doctorUserId,
    validatedAtUtc: "2026-08-09T14:30:00Z",
  };
  const deferredReport: { reject: (reason?: unknown) => void } = {
    reject: () => undefined,
  };
  const reportPromise = new Promise((_, reject) => {
    deferredReport.reject = reject;
  });
  let reportAttempts = 0;
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${summaries[0].id}` && !init?.method) {
      return Promise.resolve(rawDetail(summaries[0].id, {
        status: "Validado",
        activeRevision,
        draftRevision: null,
      }));
    }
    if (path === `/exams/${summaries[0].id}/report` && !init?.method) {
      reportAttempts += 1;
      return reportAttempts === 1 ? reportPromise : Promise.resolve(rawClinicalReport());
    }
    return defaultRequest(path, init);
  });

  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);

  expect(await screen.findByText("Carregando laudo validado…")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Perfil lipídico" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Voltar aos exames" })).toBeInTheDocument();

  deferredReport.reject(new Error("report offline"));
  expect(await screen.findByText("Não foi possível carregar o laudo validado.")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Perfil lipídico" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Voltar aos exames" })).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(await screen.findByRole("table", { name: "Todos os resultados" })).toBeInTheDocument();
  expect(reportAttempts).toBe(2);
});

test("seleção troca somente a query e busca o novo detalhe", async () => {
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: /Hemograma/ }));
  await waitFor(() => expect(window.location.search).toBe(`?exame=${summaries[1].id}`));
  expect(requestMock).toHaveBeenCalledWith(`/exams/${summaries[1].id}`);
});

test("busca, estado e categoria consultam a lista e continuam aplicados depois de abrir um exame", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${summaries[0].id}` && !init?.method) {
      return Promise.resolve(rawDetail(summaries[0].id, { status: "Processando", draftRevision: null, capabilities: { ...capabilities, canEditRevision: false, canValidate: false } }));
    }
    return defaultRequest(path, init);
  });
  renderPage(`/app/pacientes/${patient.id}/exames?origem=atalho`);

  await user.type(await screen.findByRole("searchbox", { name: "Buscar exames" }), "perfil");
  await user.click(screen.getByRole("button", { name: "Validados" }));
  await user.selectOptions(screen.getByRole("combobox", { name: "Categoria" }), "Laboratório");

  await waitFor(() => expect(requestMock).toHaveBeenCalledWith(
    `/exams/patients/${patient.id}?search=perfil&statuses=Validado&categories=Laboratorio`,
  ));
  expect(window.location.search).toBe("?origem=atalho");

  await user.click(await screen.findByRole("button", { name: "Perfil lipídico" }));
  await screen.findByRole("heading", { name: "Perfil lipídico" });
  expect(window.location.search).toBe(`?origem=atalho&exame=${summaries[0].id}`);
  await user.click(screen.getByRole("button", { name: "Voltar aos exames" }));

  expect(await screen.findByRole("searchbox", { name: "Buscar exames" })).toHaveValue("perfil");
  expect(screen.getByRole("button", { name: "Validados" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("combobox", { name: "Categoria" })).toHaveValue("Laboratório");
  expect(window.location.search).toBe("?origem=atalho");
});

test("Em aberto pede à API todos os estados que ainda não foram validados", async () => {
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: "Em aberto" }));

  await waitFor(() => {
    const listed = requestMock.mock.calls
      .map(([path]) => new URL(String(path), "http://clinicflow.test"))
      .find((url) => url.pathname === `/exams/patients/${patient.id}` && url.searchParams.has("statuses"));
    expect(listed?.searchParams.get("statuses")?.split(",").sort())
      .toEqual(["Anexado", "EmRevisao", "Falhou", "Pendente", "Processando"]);
  });
});

test("carregar mais anexa sem duplicar, na ordem da API, e preserva os filtros", async () => {
  const user = userEvent.setup();
  const firstPage = [
    { ...summaries[0], id: "30000000-0000-4000-8000-000000000001", name: "Exame para revisar", status: "EmRevisao" },
    { ...summaries[0], id: "30000000-0000-4000-8000-000000000002", name: "Exame repetido", status: "Processando" },
  ];
  const secondPage = [
    firstPage[1],
    { ...summaries[0], id: "30000000-0000-4000-8000-000000000003", name: "Exame com falha", status: "Falhou" },
    { ...summaries[0], id: "30000000-0000-4000-8000-000000000004", name: "Exame validado", status: "Validado" },
  ];
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith(`/exams/patients/${patient.id}`) && !init?.method) {
      const query = new URL(path, "http://clinicflow.test").searchParams;
      if (query.get("search") === "Exame" && query.get("categories") === "Laboratorio") {
        return Promise.resolve(pagePayload({
          items: query.get("cursor") === "cursor-2" ? secondPage : firstPage,
          nextCursor: query.get("cursor") === "cursor-2" ? null : "cursor-2",
        }));
      }
    }
    return defaultRequest(path, init);
  });
  renderPage();

  await user.type(await screen.findByRole("searchbox", { name: "Buscar exames" }), "Exame");
  await user.selectOptions(screen.getByRole("combobox", { name: "Categoria" }), "Laboratório");
  await waitFor(() => expect(requestMock).toHaveBeenCalledWith(
    `/exams/patients/${patient.id}?search=Exame&categories=Laboratorio`,
  ));
  await user.click(await screen.findByRole("button", { name: "Carregar mais" }));

  await waitFor(() => expect(requestMock).toHaveBeenCalledWith(
    `/exams/patients/${patient.id}?search=Exame&categories=Laboratorio&cursor=cursor-2`,
  ));
  await waitFor(() => expect(screen.getAllByRole("rowheader").map((header) => header.textContent)).toEqual([
    "Exame para revisar", "Exame repetido", "Exame com falha", "Exame validado",
  ]));
  expect(screen.getByText("4 laudos neste filtro")).toBeInTheDocument();
  expect(screen.getByRole("searchbox", { name: "Buscar exames" })).toHaveValue("Exame");
  expect(screen.getByRole("combobox", { name: "Categoria" })).toHaveValue("Laboratório");
  expect(screen.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();
});

test("nenhum resultado mantém filtros visíveis e limpar filtros reseta todos", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith(`/exams/patients/${patient.id}?`) && !init?.method) {
      return Promise.resolve(pagePayload({ items: [], nextCursor: null }));
    }
    return defaultRequest(path, init);
  });
  renderPage();
  await screen.findByText("Perfil lipídico");

  await user.type(screen.getByRole("searchbox", { name: "Buscar exames" }), "sem correspondência");
  await user.click(screen.getByRole("button", { name: "Em aberto" }));
  await user.selectOptions(screen.getByRole("combobox", { name: "Categoria" }), "Imagem");
  await user.click(screen.getByRole("checkbox", { name: "Incluir cancelados" }));

  expect(await screen.findByText("Nenhum exame corresponde aos filtros.")).toBeInTheDocument();
  const filters = screen.getByLabelText("Filtros de exames");
  expect(within(filters).getByRole("button", { name: "Em aberto" })).toHaveAttribute("aria-pressed", "true");
  expect(within(filters).getByRole("combobox", { name: "Categoria" })).toHaveValue("Imagem");
  expect(within(filters).getByRole("checkbox", { name: "Incluir cancelados" })).toBeChecked();
  expect(screen.getByRole("searchbox", { name: "Buscar exames" })).toHaveValue("sem correspondência");

  requestMock.mockClear();
  await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
  await waitFor(() => expect(requestMock).toHaveBeenCalledWith(`/exams/patients/${patient.id}`));
  expect(screen.getByRole("searchbox", { name: "Buscar exames" })).toHaveValue("");
  expect(screen.getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("combobox", { name: "Categoria" })).toHaveValue("");
  expect(screen.getByRole("checkbox", { name: "Incluir cancelados" })).not.toBeChecked();
  expect(await screen.findByText("Perfil lipídico")).toBeInTheDocument();
});

test("query acao anexar abre o modal de anexar laudo", async () => {
  renderPage(`/app/pacientes/${patient.id}/exames?acao=anexar`);
  expect(await screen.findByRole("dialog", { name: "Anexar laudo" })).toBeInTheDocument();
});

test("o anexo fica no cabeçalho da lista de exames e reabre o modal após fechar", async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText("Perfil lipídico");

  // Fora do cabeçalho do paciente: a ação é da aba Exames, não de todas as abas.
  expect(screen.queryByRole("link", { name: "Anexar laudo" })).not.toBeInTheDocument();
  const list = screen.getByRole("region", { name: "Exames" });
  const attach = within(list).getByRole("button", { name: "Anexar laudo" });

  await user.click(attach);
  expect(await screen.findByRole("dialog", { name: "Anexar laudo" }))
    .toBeVisible();
  expect(window.location.search).toBe("?acao=anexar");
  await user.click(screen.getByRole("button", { name: "Fechar" }));
  await waitFor(() => expect(window.location.search).toBe(""));

  await user.click(within(list).getByRole("button", { name: "Anexar laudo" }));
  expect(await screen.findByRole("dialog", { name: "Anexar laudo" }))
    .toBeVisible();
});

test("sem capacidade de anexar a leitura continua e o anexo some da lista, vazia ou não", async () => {
  let items: unknown[] = summaries;
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith(`/exams/patients/${patient.id}`) && !init?.method) {
      return Promise.resolve(pagePayload({ items, capabilities: { canAttachDocument: false } }));
    }
    return defaultRequest(path, init);
  });
  const view = renderPage();
  expect(await screen.findByText("Perfil lipídico")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Anexar laudo" })).not.toBeInTheDocument();
  view.unmount();

  items = [];
  renderPage();
  await screen.findByRole("region", { name: "Começar histórico de exames" });
  expect(screen.queryByRole("button", { name: "Anexar laudo" })).not.toBeInTheDocument();
});

test("com a lista vazia o anexo abre pelo cabeçalho da lista", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith(`/exams/patients/${patient.id}`) && !init?.method) {
      return Promise.resolve(pagePayload({ items: [], capabilities: { canAttachDocument: true } }));
    }
    return defaultRequest(path, init);
  });
  renderPage();

  await screen.findByRole("region", { name: "Começar histórico de exames" });
  await user.click(screen.getByRole("button", { name: "Anexar laudo" }));

  expect(await screen.findByRole("dialog", { name: "Anexar laudo" })).toBeInTheDocument();
  expect(window.location.search).toBe("?acao=anexar");
});

test("falha da lista não derruba o exame aberto e aparece, com retry, ao voltar para a tabela", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith(`/exams/patients/${patient.id}`) && !init?.method) return Promise.reject(new Error("list offline"));
    if (path === `/exams/${summaries[0].id}` && !init?.method) {
      return Promise.resolve(rawDetail(summaries[0].id, { status: "Processando", draftRevision: null, capabilities: { ...capabilities, canEditRevision: false, canValidate: false } }));
    }
    return defaultRequest(path, init);
  });
  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);
  expect(await screen.findByRole("heading", { name: "Perfil lipídico" })).toBeInTheDocument();
  expect(screen.queryByText("Não foi possível carregar os exames.")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Voltar aos exames" }));
  expect(await screen.findByText("Não foi possível carregar os exames.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
});

test("substitui o erro da lista por acesso clínico pendente no HTTP 403", async () => {
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith(`/exams/patients/${patient.id}`) && !init?.method) {
      return Promise.reject(
        new ApiError("Usuário sem acesso clínico ao paciente.", 403),
      );
    }
    return defaultRequest(path, init);
  });

  renderPage();

  expect(await screen.findByRole("heading", { name: "Acesso clínico pendente" }))
    .toBeVisible();
  expect(screen.getByRole("button", { name: `Enviar autorização de ${patient.id}` }))
    .toBeVisible();
  expect(screen.queryByRole("table", { name: "Exames" })).not.toBeInTheDocument();
  expect(screen.queryByText("Algo saiu do fluxo")).not.toBeInTheDocument();
});

test("falha do exame oferece retry no lugar e a tabela continua a um Voltar", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${summaries[0].id}` && !init?.method) return Promise.reject(new Error("detail offline"));
    return defaultRequest(path, init);
  });
  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);
  expect(await screen.findByText("Não foi possível carregar este exame.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Voltar aos exames" }));
  expect(await screen.findByRole("button", { name: "Perfil lipídico" })).toBeInTheDocument();
});

test("reprocessa falha pelo endpoint tipado e preserva seleção", async () => {
  const user = userEvent.setup();
  let reprocessed = false;
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${summaries[0].id}` && !init?.method) {
      return Promise.resolve(reprocessed
        ? rawDetail(summaries[0].id, { status: "Pendente", draftRevision: null, capabilities: { ...capabilities, canEditRevision: false, canValidate: false } })
        : rawDetail(summaries[0].id, { status: "Falhou", error: "Falha sanitizada", draftRevision: null, capabilities: { ...capabilities, canEditRevision: false, canValidate: false, canReprocess: true } }));
    }
    if (path === `/exams/${summaries[0].id}/reprocess` && init?.method === "POST") {
      reprocessed = true;
      // Contrato real do endpoint: um resumo do reprocessamento, não o detalhe do exame.
      return Promise.resolve({ examId: summaries[0].id, patientId: patient.id, status: "Pendente", version: 3, attemptsRemaining: 1, updatedAtUtc: "2026-08-09T12:00:00Z" });
    }
    return defaultRequest(path, init);
  });
  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);
  await user.click(await screen.findByRole("button", { name: "Tentar processar novamente" }));
  await waitFor(() => expect(requestMock).toHaveBeenCalledWith(`/exams/${summaries[0].id}/reprocess`, { method: "POST" }));
  expect(window.location.search).toContain(summaries[0].id);
  // O detalhe é recarregado em vez de montado a partir do resumo.
  expect(await screen.findByText("Laudo recebido. Aguardando o início da extração.")).toBeInTheDocument();
});

test("abre o PDF pela lista sem trocar o exame selecionado", async () => {
  const user = userEvent.setup();
  const tab = { location: { href: "" }, opener: {} as unknown, close: vi.fn() };
  const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:exam-list");
  renderPage();

  // Cada laudo abre o próprio PDF; o primeiro da lista é o que está em revisão.
  const [documentButton] = await screen.findAllByRole("button", { name: "Abrir PDF" });
  expect(documentButton).toHaveAccessibleDescription("Perfil lipídico");
  await user.click(documentButton);

  await waitFor(() => expect(requestBlobMock).toHaveBeenCalledWith(`/exams/${summaries[0].id}/document`));
  await waitFor(() => expect(tab.location.href).toBe("blob:exam-list"));
  expect(window.location.search).not.toContain("exame=");
  open.mockRestore();
});

test("com a IA indisponível o anexo guarda o documento e diz o motivo, sem falha", async () => {
  const user = userEvent.setup();
  let uploaded: FormData | undefined;
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === "/exams/analysis-availability") return Promise.resolve({ available: false, reason: "DesabilitadaPelaClinica" });
    if (path === `/exams/patients/${patient.id}/documents` && init?.method === "POST") {
      uploaded = init.body as FormData;
      return Promise.resolve(rawDetail("33333333-3333-4333-8333-333333333333", { status: "Anexado", analysisHold: "Indisponivel", draftRevision: null, capabilities: { ...capabilities, canEditRevision: false, canValidate: false, canRequestAnalysis: true } }));
    }
    if (path === "/exams/33333333-3333-4333-8333-333333333333" && !init?.method) {
      return Promise.resolve(rawDetail("33333333-3333-4333-8333-333333333333", { status: "Anexado", analysisHold: "Indisponivel", draftRevision: null, capabilities: { ...capabilities, canEditRevision: false, canValidate: false, canRequestAnalysis: true } }));
    }
    return defaultRequest(path, init);
  });
  renderPage(`/app/pacientes/${patient.id}/exames?acao=anexar`);

  const dialog = await screen.findByRole("dialog", { name: "Anexar laudo" });
  const option = await within(dialog).findByRole("checkbox", { name: "Analisar com IA" });
  await waitFor(() => expect(option).toBeDisabled());
  expect(option).toHaveAccessibleDescription(/desativada nas configurações da clínica/);

  await user.upload(within(dialog).getByLabelText("Selecionar arquivo PDF"), new File(["%PDF-1.7\ncontent"], "laudo.pdf", { type: "application/pdf" }));
  await user.click(within(dialog).getByRole("button", { name: "Guardar documento" }));

  expect(await within(dialog).findByText("Documento salvo")).toBeInTheDocument();
  expect(uploaded?.get("analyze")).toBe("false");
  expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
});

test("pede a análise de um documento guardado e mostra a recusa quando a IA não está disponível", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${summaries[0].id}` && !init?.method) {
      return Promise.resolve(rawDetail(summaries[0].id, { status: "Anexado", analysisHold: "NaoSolicitada", draftRevision: null, capabilities: { ...capabilities, canEditRevision: false, canValidate: false, canRequestAnalysis: true } }));
    }
    if (path === `/exams/${summaries[0].id}/reprocess` && init?.method === "POST") {
      return Promise.reject(new ApiError("A análise por IA está sem créditos disponíveis. O documento continua salvo; tente novamente mais tarde.", 409));
    }
    return defaultRequest(path, init);
  });
  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);

  await user.click(await screen.findByRole("button", { name: "Analisar com IA" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("sem créditos disponíveis");
  expect(screen.getByRole("heading", { name: "Documento salvo, sem análise por IA" })).toBeInTheDocument();
});

test("troca entre falhas cacheadas exige nova confirmação para o exame selecionado", async () => {
  const user = userEvent.setup();
  const firstId = summaries[0].id;
  const secondId = summaries[1].id;
  const failedCapabilities = {
    ...capabilities,
    canEditRevision: false,
    canValidate: false,
    canDiscardFailedExam: true,
  };
  const failedSummaries = summaries.map((summary) => ({
    ...summary,
    status: "Falhou",
    hasDocument: true,
  }));
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity },
      mutations: { retry: false },
    },
  });
  client.setQueryData(examKeys.detail(firstId), normalizePatientExamDetail(rawDetail(firstId, {
    status: "Falhou",
    version: 7,
    error: "Falha A",
    draftRevision: null,
    capabilities: failedCapabilities,
  }) as PatientExamDetailTransport));
  client.setQueryData(examKeys.detail(secondId), normalizePatientExamDetail(rawDetail(secondId, {
    status: "Falhou",
    version: 9,
    error: "Falha B",
    draftRevision: null,
    capabilities: failedCapabilities,
  }) as PatientExamDetailTransport));
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith(`/exams/patients/${patient.id}`) && !init?.method) {
      return Promise.resolve(pagePayload({ items: failedSummaries }));
    }
    return defaultRequest(path, init);
  });

  renderPage(`/app/pacientes/${patient.id}/exames?exame=${firstId}`, client);
  await user.click(await screen.findByRole("button", { name: "Descartar laudo" }));
  expect(screen.getByRole("region", { name: "Confirmar descarte do laudo" })).toBeInTheDocument();

  await user.click(await screen.findByRole("button", { name: "Próximo exame" }));
  await waitFor(() => expect(window.location.search).toBe(`?exame=${secondId}`));

  expect(screen.getByRole("heading", { name: "Hemograma" })).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Confirmar descarte do laudo" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Descartar laudo" })).toBeInTheDocument();
  expect(requestMock.mock.calls.some(([path, init]) => path.endsWith("/discard") && init?.method === "POST"))
    .toBe(false);
});

test("descarta revisão com a versão selecionada, limpa o detalhe e abre o fluxo de anexo", async () => {
  const user = userEvent.setup();
  const reviewId = summaries[0].id;
  const reviewVersion = 7;
  let discarded = false;
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith(`/exams/patients/${patient.id}`) && !init?.method) {
      return Promise.resolve(pagePayload({
        items: discarded ? summaries.filter((exam) => exam.id !== reviewId) : summaries,
      }));
    }
    if (path === `/exams/${reviewId}` && !init?.method) {
      return Promise.resolve(rawDetail(reviewId, {
        status: "EmRevisao",
        version: reviewVersion,
        capabilities: { ...capabilities, canDiscardExam: true },
      }));
    }
    if (path === `/exams/${reviewId}/discard` && init?.method === "POST") {
      discarded = true;
      return Promise.resolve(rawDetail(reviewId, {
        status: "Cancelado",
        version: reviewVersion + 1,
        capabilities: { ...capabilities, canEditRevision: false, canValidate: false },
      }));
    }
    return defaultRequest(path, init);
  });

  const { client } = renderPage(`/app/pacientes/${patient.id}/exames?exame=${reviewId}`);
  await user.click(await screen.findByRole("button", { name: "Descartar exame" }));
  await user.click(screen.getByRole("button", { name: "Descartar exame" }));

  await waitFor(() => expect(requestMock).toHaveBeenCalledWith(
    `/exams/${reviewId}/discard`,
    { method: "POST", body: JSON.stringify({ expectedVersion: reviewVersion }) },
  ));
  await waitFor(() => expect(window.location.search).toBe("?acao=anexar"));
  expect(client.getQueryData(examKeys.detail(reviewId))).toBeUndefined();
  await waitFor(() => expect(
    requestMock.mock.calls.filter(([path, init]) => path.startsWith(`/exams/patients/${patient.id}`) && !init?.method),
  ).toHaveLength(2));
});

test("descarta duplicata falha, remove detalhe e reabre anexo com o mesmo arquivo", async () => {
  const user = userEvent.setup();
  const failedId = summaries[0].id;
  const failedVersion = 7;
  let discarded = false;
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith(`/exams/patients/${patient.id}`) && !init?.method) {
      return Promise.resolve(pagePayload({
        items: discarded ? summaries.filter((exam) => exam.id !== failedId) : summaries,
      }));
    }
    if (path === `/exams/${failedId}` && !init?.method) {
      return Promise.resolve(rawDetail(failedId, {
        status: "Falhou",
        version: failedVersion,
        error: "Falha sanitizada",
        draftRevision: null,
        capabilities: {
          ...capabilities,
          canEditRevision: false,
          canValidate: false,
          canDiscardFailedExam: true,
        },
      }));
    }
    if (path === `/exams/patients/${patient.id}/documents` && init?.method === "POST") {
      return Promise.reject(new ApiError("Duplicado", 409, { existingExamId: failedId }));
    }
    if (path === `/exams/${failedId}/discard` && init?.method === "POST") {
      discarded = true;
      return Promise.resolve(rawDetail(failedId, { status: "Cancelado", version: failedVersion + 1 }));
    }
    return defaultRequest(path, init);
  });

  const { client } = renderPage(`/app/pacientes/${patient.id}/exames?acao=anexar`);
  const composer = await screen.findByRole("dialog", { name: "Anexar laudo" });
  await user.upload(
    within(composer).getByLabelText("Selecionar arquivo PDF"),
    new File(["%PDF-1.7\nconteúdo sintético"], "laudo.pdf", { type: "application/pdf" }),
  );
  await user.type(within(composer).getByLabelText("Nome do exame (opcional)"), "Hemograma");
  await user.selectOptions(within(composer).getByLabelText("Tipo de exame"), "Laboratório");
  await user.click(within(composer).getByRole("button", { name: "Enviar laudo" }));
  await user.click(await within(composer).findByRole("button", { name: "Abrir exame existente" }));

  await user.click(await screen.findByRole("button", { name: "Descartar laudo" }));
  await user.click(screen.getByRole("button", { name: "Descartar e enviar novamente" }));

  await waitFor(() => expect(requestMock).toHaveBeenCalledWith(
    `/exams/${failedId}/discard`,
    { method: "POST", body: JSON.stringify({ expectedVersion: failedVersion }) },
  ));
  await waitFor(() => expect(window.location.search).toBe("?acao=anexar"));
  expect(screen.getByRole("status")).toHaveTextContent("laudo.pdf selecionado");
  expect(client.getQueryData(examKeys.detail(failedId))).toBeUndefined();
  await waitFor(() => expect(
    requestMock.mock.calls.filter(([path, init]) => path.startsWith(`/exams/patients/${patient.id}`) && !init?.method),
  ).toHaveLength(2));
  expect(screen.queryByRole("button", { name: /Perfil lipídico/ })).not.toBeInTheDocument();
});

test("conflito ao descartar preserva seleção e recarrega somente por ação explícita", async () => {
  const user = userEvent.setup();
  const failedId = summaries[0].id;
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${failedId}` && !init?.method) {
      return Promise.resolve(rawDetail(failedId, {
        status: "Falhou",
        version: 7,
        error: "Falha sanitizada",
        draftRevision: null,
        capabilities: {
          ...capabilities,
          canEditRevision: false,
          canValidate: false,
          canDiscardFailedExam: true,
        },
      }));
    }
    if (path === `/exams/${failedId}/discard` && init?.method === "POST") {
      return Promise.reject(new ApiError("Conflito técnico", 409, { currentVersion: 8 }));
    }
    return defaultRequest(path, init);
  });

  renderPage(`/app/pacientes/${patient.id}/exames?exame=${failedId}`);
  await user.click(await screen.findByRole("button", { name: "Descartar laudo" }));
  await user.click(screen.getByRole("button", { name: "Descartar e enviar novamente" }));

  expect(await screen.findByRole("button", { name: "Recarregar dados atuais" })).toBeInTheDocument();
  expect(window.location.search).toBe(`?exame=${failedId}`);
  expect(requestMock.mock.calls.filter(([path, init]) => path === `/exams/${failedId}` && !init?.method)).toHaveLength(1);

  await user.click(screen.getByRole("button", { name: "Recarregar dados atuais" }));
  await waitFor(() => expect(
    requestMock.mock.calls.filter(([path, init]) => path === `/exams/${failedId}` && !init?.method),
  ).toHaveLength(2));
});

test("classificação converte categoria e envia a versão atual ao endpoint versionado", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${summaries[0].id}` && !init?.method) {
      return Promise.resolve(rawDetail(summaries[0].id, {
        category: "NaoClassificado",
        capabilities: { ...capabilities, canClassify: true, canValidate: false },
      }));
    }
    if (path === `/exams/${summaries[0].id}/classification` && init?.method === "PUT") {
      return Promise.resolve(rawDetail(summaries[0].id, { category: "Imagem", version: 3 }));
    }
    return defaultRequest(path, init);
  });

  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);
  await user.selectOptions(await screen.findByLabelText("Categoria clínica do exame"), "Imagem");
  await user.click(screen.getByRole("button", { name: "Classificar exame" }));

  await waitFor(() => expect(requestMock).toHaveBeenCalledWith(
    `/exams/${summaries[0].id}/classification`,
    { method: "PUT", body: JSON.stringify({ category: "Imagem", expectedVersion: 2 }) },
  ));
});

test("Voltar aos exames remove somente o exame da query", async () => {
  const user = userEvent.setup();
  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}&origem=atalho`);
  await user.click(await screen.findByRole("button", { name: "Voltar aos exames" }));
  await waitFor(() => expect(window.location.search).toBe("?origem=atalho"));
});

function validatedWithPendingReference() {
  const pendingResult = {
    id: "result-1", order: 0, catalogCode: null, name: "Ferritina", numericValue: 98, textValue: "98,0", unit: "ng/mL",
    referenceText: null, outOfRangeSuggestion: null, confidence: 0.99, referenceState: "indeterminado",
    referenceSelection: "divergente",
    referenceOptions: [
      { group: null, label: "Homens", rangeText: "23,9 a 336,2 ng/mL", applied: false, relevant: false },
      { group: null, label: "Mulheres", rangeText: "11,0 a 306,8 ng/mL", applied: false, relevant: false },
    ],
  };
  const activeRevision = {
    ...rawDetail().draftRevision,
    status: "Validada",
    validatedByUserId: doctorUserId,
    validatedAtUtc: "2026-08-09T14:30:00Z",
    structuredResults: [pendingResult],
    referenceContext: { patientMismatch: true, pendingCount: 1, registrationApplied: false },
  };
  const validated = rawDetail(summaries[0].id, {
    status: "Validado",
    version: 3,
    activeRevision,
    draftRevision: null,
    capabilities: { ...capabilities, canOpenCorrection: true },
  });
  const correction = {
    ...activeRevision,
    id: "revision-2",
    number: 2,
    status: "Rascunho",
    correctionReason: "Faixas de referência aplicadas pelo cadastro do paciente.",
    validatedByUserId: null,
    validatedAtUtc: null,
    referenceContext: { patientMismatch: true, pendingCount: 0, registrationApplied: true },
    structuredResults: [{
      ...pendingResult,
      id: "result-2",
      referenceText: "23,9 a 336,2 ng/mL",
      referenceCriterion: "Homens",
      referenceSelection: "aplicada",
      referenceState: "normal",
      referenceOptions: pendingResult.referenceOptions.map((option, index) => ({ ...option, applied: index === 0 })),
    }],
  };
  const corrected = rawDetail(summaries[0].id, {
    status: "Validado",
    version: 5,
    activeRevision,
    draftRevision: correction,
    capabilities: { ...capabilities, canOpenCorrection: false },
  });
  const report = rawClinicalReport({
    referenceContext: activeRevision.referenceContext,
    findings: [],
    results: [{
      id: "result-1", catalogCode: null, name: "Ferritina", subtitle: null, numericValue: 98, valueText: "98,0", unit: "ng/mL",
      referenceText: null, detailedReferenceText: null, referenceState: "indeterminado", confidence: 0.99, deltaPercent: null, history: [],
      referenceSelection: "divergente", referenceOptions: pendingResult.referenceOptions,
    }],
  });
  return { validated, corrected, report };
}

test("aplicar faixas pelo cadastro em exame validado chama a rota com a versão atual e abre a correção para validar", async () => {
  const user = userEvent.setup();
  const { validated, corrected, report } = validatedWithPendingReference();
  let current = validated;
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${summaries[0].id}` && !init?.method) return Promise.resolve(current);
    if (path === `/exams/${summaries[0].id}/report` && !init?.method) return Promise.resolve(report);
    if (path === `/exams/${summaries[0].id}/reference-context/apply` && init?.method === "POST") {
      current = corrected;
      return Promise.resolve(corrected);
    }
    return defaultRequest(path, init);
  });
  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);

  const notice = await screen.findByRole("complementary", { name: "Faixas de referência e cadastro do paciente" });
  expect(screen.getByText("Faixa por sexo e idade não aplicada")).toBeVisible();
  await user.click(within(notice).getByRole("button", { name: "Aplicar faixas pelo cadastro" }));

  // Em exame validado a mudança é uma correção: o médico cai no editor, com a faixa já aplicada.
  expect(await screen.findByText("A versão validada atual permanece publicada até esta correção ser validada.")).toBeVisible();
  expect(requestMock).toHaveBeenCalledWith(
    `/exams/${summaries[0].id}/reference-context/apply`,
    { method: "POST", body: JSON.stringify({ expectedVersion: 3 }) },
  );
  const result = screen.getByRole("group", { name: "Resultado 1" });
  expect(within(result).getByText("23,9 a 336,2 ng/mL")).toBeVisible();
  expect(within(result).getByText("Homens")).toBeVisible();
  expect(screen.getByText("Faixas por sexo e idade aplicadas pelo cadastro.")).toBeVisible();
  expect(screen.getByLabelText("Motivo da correção")).toHaveValue("Faixas de referência aplicadas pelo cadastro do paciente.");
});

test("Continuar correção abre o editor da correção de um exame validado", async () => {
  const user = userEvent.setup();
  const { corrected, report } = validatedWithPendingReference();
  requestMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path === `/exams/${summaries[0].id}` && !init?.method) return Promise.resolve(corrected);
    if (path === `/exams/${summaries[0].id}/report` && !init?.method) return Promise.resolve(report);
    return defaultRequest(path, init);
  });
  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);

  // O laudo validado continua sendo a tela padrão enquanto a correção não é validada.
  expect(await screen.findByRole("table", { name: "Todos os resultados" })).toBeVisible();
  expect(screen.queryByRole("group", { name: "Resultado 1" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Continuar correção" }));

  expect(await screen.findByRole("group", { name: "Resultado 1" })).toBeVisible();
  expect(screen.getByText("A versão validada atual permanece publicada até esta correção ser validada.")).toBeVisible();
});

function validatedExamRequest(path: string, init?: RequestInit) {
  if (path === `/exams/patients/${patient.id}/comparison`) {
    const payload = comparisonPayload();
    // Os pontos de julho vêm do laudo validado da lista, para o clique abrir um exame que existe.
    payload.series?.forEach((series) => series.points?.forEach((point) => {
      if (point.date === "2026-07-14") point.examId = summaries[0].id;
    }));
    return Promise.resolve(payload);
  }
  if (path.startsWith(`/exams/patients/${patient.id}`) && !init?.method) {
    return Promise.resolve(pagePayload({ items: [{ ...summaries[0], status: "Validado" }, summaries[1]] }));
  }
  if (path === `/exams/${summaries[0].id}` && !init?.method) {
    return Promise.resolve(rawDetail(summaries[0].id, {
      status: "Validado",
      activeRevision: { ...rawDetail().draftRevision, status: "Validada" },
      draftRevision: null,
    }));
  }
  if (path === `/exams/${summaries[0].id}/report` && !init?.method) return Promise.resolve(rawClinicalReport());
  return defaultRequest(path, init);
}

test("o comparativo é uma vista da aba: fica na URL, abre o laudo de um valor e o Voltar devolve o comparativo", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation(validatedExamRequest);
  renderPage();

  const views = await screen.findByRole("group", { name: "O que mostrar dos exames" });
  expect(within(views).getByRole("button", { name: "Laudos" })).toHaveAttribute("aria-pressed", "true");
  expect(requestMock).not.toHaveBeenCalledWith(`/exams/patients/${patient.id}/comparison`);

  await user.click(within(views).getByRole("button", { name: "Comparativo" }));
  expect(window.location.search).toBe("?vista=comparativo");
  await user.click(await screen.findByRole("button", { name: /Glicose em jejum, 14\/07\/2026: 104 mg\/dL/ }));

  expect(await screen.findByRole("table", { name: "Todos os resultados" })).toBeInTheDocument();
  expect(window.location.search).toBe(`?vista=comparativo&exame=${summaries[0].id}`);

  await user.click(screen.getByRole("button", { name: "Voltar aos exames" }));
  expect(await screen.findByRole("button", { name: /Glicose em jejum, 14\/07\/2026/ })).toBeInTheDocument();
  expect(window.location.search).toBe("?vista=comparativo");

  await user.click(within(screen.getByRole("group", { name: "O que mostrar dos exames" })).getByRole("button", { name: "Laudos" }));
  expect(await screen.findByRole("table", { name: "Exames" })).toBeInTheDocument();
  expect(window.location.search).toBe("");
});

test("do laudo validado, Comparar com outras coletas abre o comparativo só com os exames dele", async () => {
  const user = userEvent.setup();
  requestMock.mockImplementation(validatedExamRequest);
  renderPage(`/app/pacientes/${patient.id}/exames?exame=${summaries[0].id}`);

  await user.click(await screen.findByRole("button", { name: "Comparar com outras coletas" }));

  expect(await screen.findByText("Só os exames do laudo “Perfil lipídico”")).toBeInTheDocument();
  expect(window.location.search).toBe(`?vista=comparativo&laudo=${summaries[0].id}`);
  expect(screen.getAllByRole("rowheader").map((header) => header.textContent))
    .toEqual(["Glicose em jejummg/dL", "CreatininaUrina · mg/dL"]);

  await user.click(screen.getByRole("button", { name: "Mostrar todos os exames" }));
  expect(window.location.search).toBe("?vista=comparativo");
  expect(screen.getAllByRole("rowheader")).toHaveLength(4);
});
