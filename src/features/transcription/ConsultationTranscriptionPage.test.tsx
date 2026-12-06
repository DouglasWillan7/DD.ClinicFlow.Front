import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { UnsavedChangesProvider } from "../../app/unsavedChanges";
import { ConsultationTranscriptionPage } from "./ConsultationTranscriptionPage";

interface CaptureDouble {
  callbacks: { onCallLost?: () => void; onCallLeak?: () => void };
  options: { call?: unknown; resumeFrom?: { sequence: number; offsetMs: number } };
  stop: ReturnType<typeof vi.fn>;
  attachCall: ReturnType<typeof vi.fn>;
}

const { authState, requestMock, hubMock, captures, captureStart, pickCallAudioMock } = vi.hoisted(() => ({
  captures: [] as CaptureDouble[],
  /** Motivo pelo qual a próxima captura não abre (microfone negado); null quando abre. */
  captureStart: { failure: null as string | null },
  pickCallAudioMock: vi.fn(),
  authState: {
    session: {
      name: "Dra. Ana Martins",
      userClinicId: "uc-doctor",
      clinicRole: "Doctor" as "Doctor" | "Secretary",
      isAdmin: false,
      roles: ["Doctor"] as ("Admin" | "Secretary" | "Doctor")[],
      tokens: { accessToken: "test-token" },
    },
  },
  requestMock: vi.fn(),
  hubMock: {
    on: vi.fn(),
    start: vi.fn(() => Promise.resolve()),
    invoke: vi.fn(() => Promise.resolve()),
    stop: vi.fn(() => Promise.resolve()),
  },
}));

vi.mock("@microsoft/signalr", () => ({
  HubConnectionBuilder: class {
    withUrl() { return this; }
    withAutomaticReconnect() { return this; }
    configureLogging() { return this; }
    build() { return hubMock; }
  },
  LogLevel: { None: 0 },
}));

vi.mock("./MicrophoneCaptureService", () => ({
  MicrophoneCaptureService: class {
    start = vi.fn(() => captureStart.failure ? Promise.reject(new Error(captureStart.failure)) : Promise.resolve());
    pause = vi.fn(() => Promise.resolve());
    resume = vi.fn(() => Promise.resolve());
    stop = vi.fn(() => Promise.resolve());
    attachCall = vi.fn();
    callbacks: CaptureDouble["callbacks"];
    options: CaptureDouble["options"];
    constructor(_sessionId: string, _token: () => string, callbacks = {}, options = {}) {
      this.callbacks = callbacks;
      this.options = options;
      captures.push(this);
    }
  },
}));

vi.mock("./callAudioCapture", async (importOriginal) => ({
  ...await importOriginal<typeof import("./callAudioCapture")>(),
  pickCallAudio: pickCallAudioMock,
}));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    request: requestMock,
    session: authState.session,
  }),
}));

const appointmentId = "55555555-5555-4555-8555-555555555555";
const sessionId = "44444444-4444-4444-8444-444444444444";

const importantPoint = {
  id: "66666666-6666-4666-8666-666666666666",
  category: "Symptom",
  generatedText: "Paciente relata dor.",
  reviewedText: null,
  displayText: "Paciente relata dor.",
  status: "Draft",
  version: 1,
  firstEvidenceStartTimeMs: 2_000,
  evidence: [{
    segmentId: "two",
    quote: "dor",
    quoteStart: 14,
    quoteLength: 3,
    startTimeMs: 2_000,
  }],
};

let transcriptPayload: unknown;
let recordPayload: {
  appointmentId: string;
  manualText: string;
  manualTextUpdatedAtUtc: string | null;
  notes: unknown[];
  capabilities: { canEditRecord: boolean; canAddNotes: boolean };
};
let transcriptionAvailable: boolean;

/**
 * Rotas do registro (evolução, notas e disponibilidade da IA) que toda tela de atendimento consulta;
 * os testes que trocam o mock de requisições continuam respondendo a elas.
 */
function withRecordRoutes(
  handler: (path: string, init?: RequestInit) => Promise<unknown>,
) {
  return (path: string, init?: RequestInit) => {
    if (path === `/consultations/${appointmentId}/record`) return Promise.resolve(recordPayload);
    if (path === "/consultations/transcription-availability") {
      return Promise.resolve({ available: transcriptionAvailable });
    }
    return handler(path, init);
  };
}
let pointsPayload: {
  sessionId: string | null;
  processingStatus: string;
  waitingForSpeakerCount: number;
  updatedAtUtc: string | null;
  points: typeof importantPoint[];
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rendered = render(<QueryClientProvider client={client}>
    <UnsavedChangesProvider>
      <ConsultationTranscriptionPage appointmentId={appointmentId} />
    </UnsavedChangesProvider>
  </QueryClientProvider>);
  return { ...rendered, client };
}

function emitHubEvent(name: string, payload: unknown) {
  const handler = hubMock.on.mock.calls.find(([eventName]) => eventName === name)?.[1];
  expect(handler).toBeTypeOf("function");
  act(() => handler(payload));
}

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
  authState.session = {
    name: "Dra. Ana Martins",
    userClinicId: "uc-doctor",
    clinicRole: "Doctor",
    isAdmin: false,
    roles: ["Doctor"],
    tokens: { accessToken: "test-token" },
  };
  transcriptPayload = {
    session: { id: sessionId, appointmentId, startedAtUtc: "2026-08-12T12:00:00Z", endedAtUtc: "2026-08-12T12:10:00Z",
      status: "Completed", lastAudioSequence: 100, isDegraded: false },
    segments: [
      { id: "one", sequence: 1, providerStreamNumber: 1, providerSpeakerTag: 0, speakerRole: "Unknown", startTimeMs: 0, endTimeMs: 1_000, text: "Como você está?" },
      { id: "two", sequence: 2, providerStreamNumber: 1, providerSpeakerTag: 0, speakerRole: "Unknown", startTimeMs: 2_000, endTimeMs: 3_000, text: "Sentiu alguma dor?" },
      { id: "no-tag", sequence: 3, providerStreamNumber: 1, providerSpeakerTag: null, speakerRole: "Unknown", startTimeMs: 4_000, endTimeMs: 5_000, text: "Trecho sem identificação técnica." },
    ],
  };
  pointsPayload = {
    sessionId,
    processingStatus: "Available",
    waitingForSpeakerCount: 0,
    updatedAtUtc: "2026-08-13T12:00:00Z",
    points: [importantPoint],
  };
  recordPayload = {
    appointmentId,
    manualText: "",
    manualTextUpdatedAtUtc: null,
    notes: [],
    capabilities: { canEditRecord: false, canAddNotes: true },
  };
  transcriptionAvailable = true;
  window.history.replaceState(null, "", "/app/consultas/" + appointmentId);
  requestMock.mockReset();
  hubMock.on.mockClear(); hubMock.start.mockClear(); hubMock.invoke.mockClear(); hubMock.stop.mockClear();
  captures.length = 0;
  captureStart.failure = null;
  pickCallAudioMock.mockReset();
  requestMock.mockImplementation(withRecordRoutes((path: string) => {
    if (path === `/appointments/${appointmentId}`) return Promise.resolve({
      id: appointmentId, patientId: "33333333-3333-4333-8333-333333333333", patientName: "Marina Oliveira",
      doctorUserId: "11111111-1111-4111-8111-111111111111", startUtc: "2026-08-12T12:00:00Z",
      endUtc: "2026-08-12T13:00:00Z", type: "InPerson", status: "Completed", notes: null,
      actualStartUtc: "2026-08-12T12:04:00Z", actualEndUtc: "2026-08-12T12:42:00Z",
      createdAtUtc: "2026-08-10T12:00:00Z",
    });
    if (path === `/consultations/${appointmentId}/transcription`) return Promise.resolve(transcriptPayload);
    if (path === `/consultations/${appointmentId}/important-points`) return Promise.resolve(pointsPayload);
    if (path === `/transcription-sessions/${sessionId}/speaker`) return Promise.resolve(undefined);
    return Promise.reject(new Error(`rota inesperada: ${path}`));
  }));
});

test("identifica uma voz e atualiza todas as falas do mesmo stream", async () => {
  const user = userEvent.setup();
  renderPage();

  const actions = await screen.findAllByRole("button", { name: "Identificar voz 1 como Médico" });
  expect(actions).toHaveLength(1);
  // Voz 1 na identificação e no bloco das suas duas falas seguidas; o trecho sem voz fica à parte.
  expect(screen.getAllByText(/não identificada/)).toHaveLength(3);
  await user.click(actions[0]);

  await waitFor(() => expect(screen.getAllByText("Voz não identificada")).toHaveLength(1));
  expect(screen.getAllByText("Dra. Ana Martins")).toHaveLength(2);
  expect(requestMock).toHaveBeenCalledWith(`/transcription-sessions/${sessionId}/speaker`, {
    method: "PUT",
    body: JSON.stringify({ providerStreamNumber: 1, providerSpeakerTag: 0, role: "Doctor" }),
  });
});

test("mostra as vozes no registro e, ao lado, Notas, Pontos e Dados nesta ordem", async () => {
  renderPage();

  const record = (await screen.findByRole("heading", { name: "Registro do atendimento" })).closest("section")!;
  const voices = screen.getByRole("heading", { name: "Identificação das vozes" }).closest("section")!;
  expect(record).toContainElement(voices);
  const notes = (await screen.findByRole("heading", { name: "Notas e observações" })).closest("section")!;
  const points = (await screen.findByRole("heading", { name: "Pontos importantes" })).closest("section")!;
  const details = screen.getByRole("heading", { name: "Dados da consulta" }).closest("section")!;
  expect(notes.compareDocumentPosition(points) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(points.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("exibe horários agendados e efetivos como informações distintas", async () => {
  renderPage();

  const details = (await screen.findByRole("heading", {
    name: "Dados da consulta",
  })).closest("section")!;
  expect(details).toHaveTextContent("Início agendado");
  expect(details).toHaveTextContent("Início efetivo");
  expect(details).toHaveTextContent("Término efetivo");
  expect(details).toHaveTextContent("38 min");
});

test("AccessRequired bloqueia a consulta antes de buscar dados clínicos", async () => {
  requestMock.mockImplementation((path: string) => {
    if (path === `/appointments/${appointmentId}`) {
      return Promise.resolve({
        id: appointmentId,
        patientId: "33333333-3333-4333-8333-333333333333",
        patientName: "Marina Oliveira",
        doctorUserId: "11111111-1111-4111-8111-111111111111",
        startUtc: "2026-08-12T12:00:00Z",
        endUtc: "2026-08-12T13:00:00Z",
        type: "InPerson",
        status: "AccessRequired",
        notes: null,
        createdAtUtc: "2026-08-10T12:00:00Z",
      });
    }
    return Promise.reject(new Error(`rota inesperada: ${path}`));
  });

  renderPage();

  expect(
    await screen.findByRole("heading", { name: "Acesso aos dados necessário" }),
  ).toBeVisible();
  expect(screen.getByText(/não pode ser iniciada/)).toBeVisible();
  expect(requestMock).not.toHaveBeenCalledWith(
    `/consultations/${appointmentId}/transcription`,
  );
  expect(hubMock.start).not.toHaveBeenCalled();
});

test("Iniciar atendimento só abre o atendimento; a gravação começa em Gravar", async () => {
  transcriptPayload = { session: null, segments: [] };
  const confirmed = {
    id: appointmentId,
    patientId: "33333333-3333-4333-8333-333333333333",
    patientName: "Marina Oliveira",
    doctorUserId: "11111111-1111-4111-8111-111111111111",
    startUtc: "2026-08-12T12:00:00Z",
    endUtc: "2026-08-12T13:00:00Z",
    type: "InPerson",
    status: "Confirmed",
    notes: null,
    createdAtUtc: "2026-08-10T12:00:00Z",
  };
  requestMock.mockImplementation(withRecordRoutes((path: string, init?: RequestInit) => {
    if (path === `/appointments/${appointmentId}`) return Promise.resolve(confirmed);
    if (path === `/consultations/${appointmentId}/transcription`) {
      return Promise.resolve(transcriptPayload);
    }
    if (path === `/consultations/${appointmentId}/important-points`) {
      return Promise.resolve({ ...pointsPayload, sessionId: null, points: [] });
    }
    if (path === `/appointments/${appointmentId}/start` && init?.method === "POST") {
      return Promise.resolve({
        ...confirmed,
        status: "InProgress",
        actualStartUtc: "2026-08-12T12:04:00Z",
      });
    }
    if (
      path === `/consultations/${appointmentId}/transcription/start` &&
      init?.method === "POST"
    ) {
      return Promise.resolve({
        id: sessionId,
        appointmentId,
        startedAtUtc: "2026-08-12T12:04:00Z",
        endedAtUtc: null,
        status: "Recording",
        lastAudioSequence: 0,
        isDegraded: false,
      });
    }
    return Promise.reject(new Error(`rota inesperada: ${path}`));
  }));
  const user = userEvent.setup();

  renderPage();
  await user.click(
    await screen.findByRole("button", { name: "Iniciar atendimento" }),
  );

  await waitFor(() =>
    expect(requestMock).toHaveBeenCalledWith(
      `/appointments/${appointmentId}/start`,
      { method: "POST" },
    ),
  );
  expect(await screen.findByText(/Em atendimento ·/)).toBeVisible();
  expect(requestMock).not.toHaveBeenCalledWith(
    `/consultations/${appointmentId}/transcription/start`,
    { method: "POST" },
  );

  await user.click(await screen.findByRole("button", { name: "Gravar" }));

  await waitFor(() =>
    expect(requestMock).toHaveBeenCalledWith(
      `/consultations/${appointmentId}/transcription/start`,
      { method: "POST" },
    ),
  );
  expect(await screen.findByRole("button", { name: "Pausar" })).toBeVisible();
  // Presencial: só o microfone, sem o seletor de compartilhamento.
  expect(pickCallAudioMock).not.toHaveBeenCalled();
  expect(captures[0].options.call).toBeNull();
});

test("não inicia a transcrição quando o lifecycle detecta perda de acesso", async () => {
  transcriptPayload = { session: null, segments: [] };
  const confirmed = {
    id: appointmentId,
    patientId: "33333333-3333-4333-8333-333333333333",
    patientName: "Marina Oliveira",
    doctorUserId: "11111111-1111-4111-8111-111111111111",
    startUtc: "2026-08-12T12:00:00Z",
    endUtc: "2026-08-12T13:00:00Z",
    type: "InPerson",
    status: "Confirmed",
    notes: null,
    createdAtUtc: "2026-08-10T12:00:00Z",
  };
  requestMock.mockImplementation(withRecordRoutes((path: string, init?: RequestInit) => {
    if (path === `/appointments/${appointmentId}`) return Promise.resolve(confirmed);
    if (path === `/consultations/${appointmentId}/transcription`) {
      return Promise.resolve(transcriptPayload);
    }
    if (path === `/consultations/${appointmentId}/important-points`) {
      return Promise.resolve({ ...pointsPayload, sessionId: null, points: [] });
    }
    if (path === `/appointments/${appointmentId}/start` && init?.method === "POST") {
      return Promise.resolve({ ...confirmed, status: "AccessRequired" });
    }
    return Promise.reject(new Error(`rota inesperada: ${path}`));
  }));
  const user = userEvent.setup();

  renderPage();
  await user.click(
    await screen.findByRole("button", { name: "Iniciar atendimento" }),
  );

  expect(
    await screen.findByRole("heading", { name: "Acesso aos dados necessário" }),
  ).toBeVisible();
  expect(requestMock).not.toHaveBeenCalledWith(
    `/consultations/${appointmentId}/transcription/start`,
    { method: "POST" },
  );
});

test("finaliza o lifecycle depois de drenar a transcrição", async () => {
  const inProgress = {
    id: appointmentId,
    patientId: "33333333-3333-4333-8333-333333333333",
    patientName: "Marina Oliveira",
    doctorUserId: "11111111-1111-4111-8111-111111111111",
    startUtc: "2026-08-12T12:00:00Z",
    endUtc: "2026-08-12T13:00:00Z",
    type: "InPerson",
    status: "InProgress",
    notes: null,
    actualStartUtc: "2026-08-12T12:04:00Z",
    actualEndUtc: null,
    createdAtUtc: "2026-08-10T12:00:00Z",
  };
  transcriptPayload = {
    session: {
      id: sessionId,
      appointmentId,
      startedAtUtc: "2026-08-12T12:04:00Z",
      endedAtUtc: null,
      status: "Recording",
      lastAudioSequence: 10,
      isDegraded: false,
    },
    segments: [],
  };
  requestMock.mockImplementation(withRecordRoutes((path: string, init?: RequestInit) => {
    if (path === `/appointments/${appointmentId}`) return Promise.resolve(inProgress);
    if (path === `/consultations/${appointmentId}/transcription`) {
      return Promise.resolve(transcriptPayload);
    }
    if (path === `/consultations/${appointmentId}/important-points`) {
      return Promise.resolve({ ...pointsPayload, points: [] });
    }
    if (path === `/transcription-sessions/${sessionId}/finish` && init?.method === "POST") {
      return Promise.resolve(undefined);
    }
    if (path === `/appointments/${appointmentId}/complete` && init?.method === "POST") {
      return Promise.resolve({
        ...inProgress,
        status: "Completed",
        actualEndUtc: "2026-08-12T12:42:00Z",
      });
    }
    return Promise.reject(new Error(`rota inesperada: ${path}`));
  }));
  const user = userEvent.setup();

  renderPage();
  await user.click(
    await screen.findByRole("button", { name: "Finalizar atendimento" }),
  );
  const dialog = await screen.findByRole("dialog", { name: "Finalizar atendimento?" });
  expect(within(dialog).getByText(/A gravação será encerrada/)).toBeVisible();
  expect(requestMock).not.toHaveBeenCalledWith(
    `/appointments/${appointmentId}/complete`,
    { method: "POST" },
  );
  await user.click(within(dialog).getByRole("button", { name: "Finalizar atendimento" }));

  await waitFor(() =>
    expect(requestMock).toHaveBeenCalledWith(
      `/appointments/${appointmentId}/complete`,
      { method: "POST" },
    ),
  );
  const finishCall = requestMock.mock.calls.findIndex(
    ([path]) => path === `/transcription-sessions/${sessionId}/finish`,
  );
  const completeCall = requestMock.mock.calls.findIndex(
    ([path]) => path === `/appointments/${appointmentId}/complete`,
  );
  expect(finishCall).toBeGreaterThanOrEqual(0);
  expect(completeCall).toBeGreaterThan(finishCall);
  // Volta para a aba Atendimentos com a consulta aberta.
  await waitFor(() =>
    expect(window.location.pathname).toBe("/app/pacientes/33333333-3333-4333-8333-333333333333/atendimentos"),
  );
  expect(window.location.search).toBe(`?atendimento=${appointmentId}`);
});

test("não consulta nem renderiza pontos clínicos para Secretary", async () => {
  authState.session = {
    ...authState.session,
    userClinicId: "uc-secretary",
    clinicRole: "Secretary",
    roles: ["Secretary"],
  };
  renderPage();

  expect(await screen.findByRole("heading", { name: "Registro do atendimento" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Pontos importantes" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Notas e observações" })).not.toBeInTheDocument();
  expect(requestMock).not.toHaveBeenCalledWith(`/consultations/${appointmentId}/important-points`);
  expect(requestMock).not.toHaveBeenCalledWith(`/consultations/${appointmentId}/record`);
});

test("usa segmentId real no evento final e não duplica o mesmo segmento", async () => {
  renderPage();
  await screen.findByRole("heading", { name: "Pontos importantes" });
  const event = {
    sessionId,
    segmentId: "live-segment-id",
    sequence: 4,
    streamNumber: 1,
    speakerTag: 0,
    speakerRole: "Doctor",
    startTimeMs: 6_000,
    endTimeMs: 7_000,
    text: "Novo trecho confirmado.",
    isFinal: true,
  };

  emitHubEvent("TranscriptionFinal", event);
  emitHubEvent("TranscriptionFinal", event);

  const liveSegments = screen.getAllByText("Novo trecho confirmado.");
  expect(liveSegments).toHaveLength(1);
  expect(liveSegments[0].closest("[data-segment-id]")).toHaveAttribute("data-segment-id", "live-segment-id");
});

test("refaz a consulta REST quando um evento final não traz segmentId", async () => {
  renderPage();
  await screen.findByRole("heading", { name: "Pontos importantes" });
  const before = requestMock.mock.calls.filter(([path]) => path === `/consultations/${appointmentId}/transcription`).length;

  emitHubEvent("TranscriptionFinal", {
    sessionId,
    segmentId: null,
    sequence: 4,
    streamNumber: 1,
    speakerTag: 0,
    speakerRole: "Doctor",
    startTimeMs: 6_000,
    endTimeMs: 7_000,
    text: "Trecho sem identidade persistida.",
    isFinal: true,
  });

  await waitFor(() => expect(requestMock.mock.calls.filter(
    ([path]) => path === `/consultations/${appointmentId}/transcription`,
  )).toHaveLength(before + 1));
  expect(screen.queryByText("Trecho sem identidade persistida.")).not.toBeInTheDocument();
});

test("leva foco ao segmento, rola somente a transcrição e marca o literal", async () => {
  const windowScroll = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  const user = userEvent.setup();
  renderPage();

  const evidenceButton = await screen.findByRole("button", { name: /Ir ao trecho de Sintoma/ });
  const transcriptRegion = screen.getByRole("region", { name: "Falas transcritas" });
  // O alvo é o trecho citado, dentro do bloco das falas seguidas da mesma voz.
  const segment = screen.getByText("Sentiu alguma dor?").closest<HTMLElement>("[data-segment-id]")!;
  const transcriptScroll = vi.mocked(transcriptRegion.scrollTo);
  transcriptScroll.mockClear();
  await user.click(evidenceButton);

  expect(transcriptScroll).toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" }));
  expect(windowScroll).not.toHaveBeenCalled();
  expect(segment).toHaveFocus();
  expect(segment.querySelector("mark")?.textContent).toBe("dor");
  expect(segment.textContent).toContain("Sentiu alguma dor?");
  windowScroll.mockRestore();
});

test("remove o destaque literal depois de 1,5 segundo", async () => {
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: /Ir ao trecho de Sintoma/ }));
  expect(screen.getByText("dor", { selector: "mark" })).toBeVisible();

  await waitFor(() => expect(screen.queryByText("dor", { selector: "mark" })).not.toBeInTheDocument(), {
    timeout: 1_700,
  });
});

test("evita scroll suave quando o sistema prefere movimento reduzido", async () => {
  vi.mocked(window.matchMedia).mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as MediaQueryList);
  const user = userEvent.setup();
  renderPage();

  const transcriptRegion = await screen.findByRole("region", { name: "Falas transcritas" });
  await user.click(await screen.findByRole("button", { name: /Ir ao trecho de Sintoma/ }));
  expect(transcriptRegion.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: "auto" }));
});

test("invalida e refaz pontos pelo evento importante sem duplicar cards", async () => {
  renderPage();
  expect(await screen.findAllByRole("button", { name: /Ir ao trecho de Sintoma/ })).toHaveLength(1);
  const before = requestMock.mock.calls.filter(
    ([path]) => path === `/consultations/${appointmentId}/important-points`,
  ).length;

  emitHubEvent("importantPointsUpdated", { appointmentId, sessionId, revision: 2 });

  await waitFor(() => expect(requestMock.mock.calls.filter(
    ([path]) => path === `/consultations/${appointmentId}/important-points`,
  )).toHaveLength(before + 1));
  expect(screen.getAllByRole("button", { name: /Ir ao trecho de Sintoma/ })).toHaveLength(1);
});

test("ignora invalidação pertencente a outra consulta", async () => {
  renderPage();
  await screen.findByRole("heading", { name: "Pontos importantes" });
  const before = requestMock.mock.calls.filter(
    ([path]) => path === `/consultations/${appointmentId}/important-points`,
  ).length;

  emitHubEvent("importantPointsUpdated", { appointmentId: "another", sessionId, revision: 2 });
  await act(async () => Promise.resolve());

  expect(requestMock.mock.calls.filter(
    ([path]) => path === `/consultations/${appointmentId}/important-points`,
  )).toHaveLength(before);
});

test("mantém transcript e vozes disponíveis quando o provider de pontos falha", async () => {
  pointsPayload = {
    sessionId,
    processingStatus: "Unavailable",
    waitingForSpeakerCount: 0,
    updatedAtUtc: null,
    points: [importantPoint],
  };
  renderPage();

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Os pontos importantes estão temporariamente indisponíveis.",
  );
  expect(screen.getByRole("region", { name: "Falas transcritas" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Identificação das vozes" })).toBeVisible();
});

function inProgressAppointment() {
  return {
    id: appointmentId,
    patientId: "33333333-3333-4333-8333-333333333333",
    patientName: "Marina Oliveira",
    doctorUserId: "11111111-1111-4111-8111-111111111111",
    startUtc: "2026-08-12T12:00:00Z",
    endUtc: "2026-08-12T13:00:00Z",
    type: "InPerson",
    status: "InProgress",
    notes: null,
    actualStartUtc: "2026-08-12T12:04:00Z",
    actualEndUtc: null,
    createdAtUtc: "2026-08-10T12:00:00Z",
  };
}

function mockInProgress(extra?: (path: string, init?: RequestInit) => Promise<unknown> | undefined) {
  transcriptPayload = { session: null, segments: [] };
  recordPayload = { ...recordPayload, capabilities: { canEditRecord: true, canAddNotes: true } };
  requestMock.mockImplementation(withRecordRoutes((path: string, init?: RequestInit) => {
    const handled = extra?.(path, init);
    if (handled) return handled;
    if (path === `/appointments/${appointmentId}`) return Promise.resolve(inProgressAppointment());
    if (path === `/consultations/${appointmentId}/transcription`) return Promise.resolve(transcriptPayload);
    if (path === `/consultations/${appointmentId}/important-points`) {
      return Promise.resolve({ ...pointsPayload, sessionId: null, points: [] });
    }
    return Promise.reject(new Error(`rota inesperada: ${path}`));
  }));
}

test("salva a evolução manual ao sair do campo e mostra quando foi salva", async () => {
  mockInProgress((path, init) => {
    if (path === `/consultations/${appointmentId}/record/manual` && init?.method === "PUT") {
      const body = JSON.parse(String(init.body)) as { text: string };
      return Promise.resolve({
        ...recordPayload,
        manualText: body.text,
        manualTextUpdatedAtUtc: "2026-08-12T12:10:00Z",
      });
    }
    return undefined;
  });
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("tab", { name: /Evolução manual/ }));
  const field = await screen.findByRole("textbox", { name: "Evolução do atendimento" });
  await user.type(field, "Queixa: azia à noite");
  await user.tab();

  await waitFor(() =>
    expect(requestMock).toHaveBeenCalledWith(`/consultations/${appointmentId}/record/manual`, {
      method: "PUT",
      body: JSON.stringify({ text: "Queixa: azia à noite" }),
    }),
  );
  expect(await screen.findByText(/^Salva às/)).toBeVisible();
  expect(screen.getByRole("tab", { name: /Evolução manual/ })).toContainElement(
    screen.getByLabelText("com conteúdo"),
  );
});

test("sem transcrição disponível abre a evolução manual e não oferece gravação", async () => {
  transcriptionAvailable = false;
  mockInProgress();
  const user = userEvent.setup();
  renderPage();

  expect(await screen.findByRole("tab", { name: /Evolução manual/ })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("textbox", { name: "Evolução do atendimento" })).toBeVisible();

  await user.click(screen.getByRole("tab", { name: /Transcrição por IA/ }));
  expect(screen.getByText("Transcrição por IA indisponível")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Gravar" })).not.toBeInTheDocument();
});

test("avisa ao finalizar quando nada foi gravado nem escrito", async () => {
  mockInProgress();
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: "Finalizar atendimento" }));
  const dialog = await screen.findByRole("dialog", { name: "Finalizar atendimento?" });
  expect(within(dialog).getByText(/O registro está vazio/)).toBeVisible();
  await user.click(within(dialog).getByRole("button", { name: "Voltar ao atendimento" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

function fakeCallStream() {
  const track = { stop: vi.fn() };
  return { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream;
}

function mockTeleconsultation() {
  mockInProgress((path, init) => {
    if (path === `/appointments/${appointmentId}`) {
      return Promise.resolve({ ...inProgressAppointment(), type: "Teleconsultation" });
    }
    if (path === `/consultations/${appointmentId}/transcription/start` && init?.method === "POST") {
      return Promise.resolve({
        id: sessionId, appointmentId, startedAtUtc: "2026-08-12T12:05:00Z", endedAtUtc: null,
        status: "Recording", lastAudioSequence: 0, isDegraded: false,
      });
    }
    return undefined;
  });
}

const transcriptionStart = [`/consultations/${appointmentId}/transcription/start`, { method: "POST" }] as const;

test("na teleconsulta, Gravar pede a chamada antes de abrir a sessão e grava o microfone e a chamada", async () => {
  mockTeleconsultation();
  const call = fakeCallStream();
  pickCallAudioMock.mockResolvedValue({ ok: true, stream: call, surface: "browser" });
  const user = userEvent.setup();
  renderPage();

  expect(await screen.findByText(/escolha a aba ou a janela da videochamada/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Gravar" }));

  await waitFor(() => expect(captures).toHaveLength(1));
  expect(captures[0].options.call).toBe(call);
  // O seletor só abre logo depois do clique: ele vem antes de qualquer chamada à API.
  const startIndex = requestMock.mock.calls.findIndex(([path]) => path === transcriptionStart[0]);
  expect(startIndex).toBeGreaterThanOrEqual(0);
  expect(pickCallAudioMock.mock.invocationCallOrder[0]).toBeLessThan(requestMock.mock.invocationCallOrder[startIndex]);
  expect(await screen.findByText("Videochamada conectada · aba")).toBeVisible();
});

test("na teleconsulta, sem chamada escolhida a gravação não começa e dá para gravar só o microfone", async () => {
  mockTeleconsultation();
  pickCallAudioMock.mockResolvedValue({ ok: false, reason: "cancelled" });
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: "Gravar" }));

  expect(await screen.findByText(/Nenhuma chamada foi escolhida/)).toBeVisible();
  expect(requestMock).not.toHaveBeenCalledWith(...transcriptionStart);
  expect(captures).toHaveLength(0);

  await user.click(screen.getByRole("button", { name: "Gravar só o microfone" }));

  await waitFor(() => expect(captures).toHaveLength(1));
  expect(captures[0].options.call).toBeNull();
  expect(pickCallAudioMock).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Nenhuma chamada foi escolhida/)).not.toBeInTheDocument();
});

test("na teleconsulta, aba compartilhada sem som explica o que ligar e deixa escolher de novo", async () => {
  mockTeleconsultation();
  const call = fakeCallStream();
  pickCallAudioMock
    .mockResolvedValueOnce({ ok: false, reason: "noAudio", surface: "browser" })
    .mockResolvedValueOnce({ ok: true, stream: call, surface: "browser" });
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: "Gravar" }));
  expect(await screen.findByText(/A aba foi compartilhada sem som/)).toBeVisible();
  expect(requestMock).not.toHaveBeenCalledWith(...transcriptionStart);

  await user.click(screen.getByRole("button", { name: "Escolher a chamada" }));

  await waitFor(() => expect(captures).toHaveLength(1));
  expect(captures[0].options.call).toBe(call);
});

test("na teleconsulta, a chamada perdida pode ser reconectada e o vazamento pede fone uma vez", async () => {
  mockTeleconsultation();
  const first = fakeCallStream();
  const second = fakeCallStream();
  pickCallAudioMock
    .mockResolvedValueOnce({ ok: true, stream: first, surface: "browser" })
    .mockResolvedValueOnce({ ok: true, stream: second, surface: "window" });
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: "Gravar" }));
  await waitFor(() => expect(captures).toHaveLength(1));

  act(() => captures[0].callbacks.onCallLost?.());

  expect(await screen.findByText(/A chamada deixou de ser capturada. Seu microfone continua gravando./)).toBeVisible();
  expect(screen.queryByText(/Videochamada conectada/)).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Reconectar chamada" }));

  await waitFor(() => expect(captures[0].attachCall).toHaveBeenCalledWith(second));
  expect(await screen.findByText("Videochamada conectada · janela")).toBeVisible();
  expect(screen.queryByText(/deixou de ser capturada/)).not.toBeInTheDocument();

  act(() => captures[0].callbacks.onCallLeak?.());
  expect(await screen.findByText(/Seu microfone está captando o som da chamada/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Entendi" }));
  expect(screen.queryByText(/captando o som da chamada/)).not.toBeInTheDocument();
});

test("na teleconsulta gravada com a chamada, as falas já têm papel e não há vozes a identificar", async () => {
  mockTeleconsultation();
  transcriptPayload = {
    session: { id: sessionId, appointmentId, startedAtUtc: "2026-08-12T12:05:00Z", endedAtUtc: "2026-08-12T12:20:00Z",
      status: "Completed", lastAudioSequence: 50, isDegraded: false },
    segments: [
      { id: "doctor", sequence: 1, providerStreamNumber: 1, providerSpeakerTag: 0, speakerRole: "Doctor", startTimeMs: 0, endTimeMs: 1_000, text: "Desde quando dói?" },
      { id: "patient", sequence: 2, providerStreamNumber: 1, providerSpeakerTag: 1, speakerRole: "Patient", startTimeMs: 1_500, endTimeMs: 2_500, text: "Faz três dias." },
    ],
  };
  renderPage();

  expect(await screen.findByText("Faz três dias.")).toBeVisible();
  expect(screen.getByText("Desde quando dói?")).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Identificação das vozes" })).not.toBeInTheDocument();
});

test("junta as falas seguidas da mesma pessoa num bloco, com nome e horário uma vez só", async () => {
  transcriptPayload = {
    session: { id: sessionId, appointmentId, startedAtUtc: "2026-08-12T12:00:00Z", endedAtUtc: "2026-08-12T12:10:00Z",
      status: "Completed", lastAudioSequence: 30, isDegraded: false },
    segments: [
      { id: "d1", sequence: 1, providerStreamNumber: 1, providerSpeakerTag: 0, speakerRole: "Doctor", startTimeMs: 73_200, endTimeMs: 75_120, text: "É com todos esses relatos," },
      { id: "d2", sequence: 2, providerStreamNumber: 1, providerSpeakerTag: 0, speakerRole: "Doctor", startTimeMs: 76_060, endTimeMs: 80_380, text: "eu entendo que precisa de tratamento" },
      { id: "p1", sequence: 3, providerStreamNumber: 1, providerSpeakerTag: 1, speakerRole: "Patient", startTimeMs: 81_000, endTimeMs: 82_000, text: "Entendi, doutor." },
    ],
  };
  renderPage();

  const transcript = await screen.findByRole("region", { name: "Falas transcritas" });
  const blocks = within(transcript).getAllByRole("article");
  expect(blocks).toHaveLength(2);
  expect(within(blocks[0]).getByText("Dra. Ana Martins")).toBeVisible();
  expect(within(blocks[0]).getByText("01:13")).toBeVisible();
  expect(blocks[0]).toHaveTextContent("É com todos esses relatos, eu entendo que precisa de tratamento");
  expect(within(blocks[1]).getByText("Marina Oliveira")).toBeVisible();
  // Cada fala continua sendo um alvo próprio para a evidência dos pontos.
  expect(blocks[0].querySelectorAll("[data-segment-id]")).toHaveLength(2);
});

const openSession = {
  id: sessionId, appointmentId, startedAtUtc: "2026-08-12T12:05:00Z", endedAtUtc: null,
  status: "Recording", lastAudioSequence: 0, isDegraded: false,
};

/** Atendimento em andamento em que Gravar abre a sessão e a pausa da saída é aceita. */
function mockRecording(started: Record<string, unknown> = openSession) {
  mockInProgress((path, init) => {
    if (path === transcriptionStart[0] && init?.method === "POST") return Promise.resolve(started);
    if (path === `/transcription-sessions/${sessionId}/pause` && init?.method === "POST") return Promise.resolve(null);
    return undefined;
  });
}

const pauseOnLeave = [`/transcription-sessions/${sessionId}/pause`, { method: "POST" }] as const;

test("ao voltar a um atendimento com a gravação aberta, oferece retomar e continua de onde o áudio parou", async () => {
  mockRecording({ ...openSession, status: "Paused", lastAudioSequence: 120, resumeOffsetMs: 12_000 });
  // A sessão ficou aberta na API, mas esta tela acabou de ser montada: não há microfone captando.
  transcriptPayload = {
    session: { ...openSession, lastAudioSequence: 80 },
    segments: [
      { id: "one", sequence: 1, providerStreamNumber: 1, providerSpeakerTag: 0, speakerRole: "Doctor", startTimeMs: 0, endTimeMs: 1_000, text: "Como você está?" },
    ],
  };
  const user = userEvent.setup();
  renderPage();

  expect(await screen.findByText("Gravação pausada")).toBeVisible();
  expect(screen.getByText(/não está captando o áudio da consulta agora/)).toBeVisible();
  expect(screen.getByText("Como você está?")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Pausar" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Gravar" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Retomar gravação" }));

  await waitFor(() => expect(captures).toHaveLength(1));
  expect(requestMock).toHaveBeenCalledWith(...transcriptionStart);
  // A sequência e o ponto do áudio vêm da resposta de iniciar, não do que a tela tinha em cache.
  expect(captures[0].options.resumeFrom).toEqual({ sequence: 120, offsetMs: 12_000 });
  expect(await screen.findByRole("button", { name: "Pausar" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Retomar gravação" })).not.toBeInTheDocument();
});

test("uma gravação nova não é tratada como retomada", async () => {
  mockRecording({ ...openSession, status: "Starting" });
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: "Gravar" }));

  await waitFor(() => expect(captures).toHaveLength(1));
  expect(captures[0].options.resumeFrom).toBeUndefined();
});

test("sair da tela no meio da gravação encerra a captura e pausa a sessão na API", async () => {
  mockRecording();
  const user = userEvent.setup();
  const { unmount } = renderPage();
  await user.click(await screen.findByRole("button", { name: "Gravar" }));
  expect(await screen.findByRole("button", { name: "Pausar" })).toBeVisible();

  unmount();

  expect(captures[0].stop).toHaveBeenCalled();
  expect(requestMock).toHaveBeenCalledWith(...pauseOnLeave);
});

test("sair da tela sem gravação em curso não pausa nada", async () => {
  mockRecording();
  const { unmount } = renderPage();
  expect(await screen.findByRole("button", { name: "Gravar" })).toBeVisible();

  unmount();

  expect(requestMock).not.toHaveBeenCalledWith(...pauseOnLeave);
});

test("um link para fora do atendimento avisa que a gravação será pausada antes de sair", async () => {
  mockRecording();
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: "Gravar" }));
  expect(await screen.findByRole("button", { name: "Pausar" })).toBeVisible();

  await user.click(screen.getByRole("link", { name: "Pacientes" }));

  const dialog = await screen.findByRole("alertdialog", { name: "Sair do atendimento?" });
  expect(dialog).toHaveTextContent("A gravação fica pausada enquanto você estiver fora desta tela.");
  expect(window.location.pathname).toBe(`/app/consultas/${appointmentId}`);
  await user.click(within(dialog).getByRole("button", { name: "Continuar no atendimento" }));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(window.location.pathname).toBe(`/app/consultas/${appointmentId}`);

  await user.click(screen.getByRole("link", { name: "Pacientes" }));
  await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Pausar e sair" }));
  expect(window.location.pathname).toBe("/app/pacientes");
});

test("sem gravação em curso, sair do atendimento não pede confirmação", async () => {
  mockRecording();
  const user = userEvent.setup();
  renderPage();
  expect(await screen.findByRole("button", { name: "Gravar" })).toBeVisible();

  await user.click(screen.getByRole("link", { name: "Pacientes" }));

  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(window.location.pathname).toBe("/app/pacientes");
});

test("microfone negado ao gravar deixa a tela pronta para tentar de novo", async () => {
  mockRecording({ ...openSession, status: "Starting" });
  captureStart.failure = "Permissão do microfone negada. Libere o acesso para iniciar a gravação.";
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: "Gravar" }));

  expect(await screen.findByText(/Permissão do microfone negada/)).toBeVisible();
  // A sessão já foi aberta na API; sem isto a tela ficava em "Iniciando", sem botão nenhum.
  captureStart.failure = null;
  await user.click(screen.getByRole("button", { name: "Retomar gravação" }));

  await waitFor(() => expect(captures).toHaveLength(2));
  expect(captures[1].options.resumeFrom).toBeUndefined();
  expect(await screen.findByRole("button", { name: "Pausar" })).toBeVisible();
});
