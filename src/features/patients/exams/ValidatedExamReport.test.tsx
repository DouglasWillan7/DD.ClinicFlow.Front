import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ClinicalExamReport } from "../../../api/types";
import { ValidatedExamReport } from "./ValidatedExamReport";

const report: ClinicalExamReport = {
  id: "exam-validated-1",
  patientId: "patient-1",
  name: "Exames de rotina",
  category: "Laboratório",
  version: 2,
  metadata: {
    collectedAtLocal: "2026-07-29T08:28:00",
    issuedOn: "2026-08-03",
    validatedAtUtc: "2026-08-03T14:30:00Z",
    requesterName: "Dr. Mario W. F. Kloss",
    requesterRegistration: "CRM-SP 21341",
    validatorName: "Dra. Ana Paula Souza",
  },
  document: {
    fileName: "laudo-laboratorial-completo.pdf",
    sizeBytes: 714_650,
    source: "Clínica",
    pageCount: 13,
  },
  findings: [
    {
      resultId: "result-cpk",
      name: "CPK",
      valueText: "562",
      unit: "U/L",
      referenceText: "até 190 U/L",
      referenceState: "elevado",
      deltaPercent: 91,
    },
    {
      resultId: "result-hdl",
      name: "HDL-colesterol",
      valueText: "36",
      unit: "mg/dL",
      referenceText: "acima de 40 mg/dL",
      referenceState: "baixo",
      deltaPercent: -5.26,
    },
  ],
  structuredFindings: [],
  results: [
    {
      id: "result-cpk",
      catalogCode: "CPK",
      name: "CPK",
      subtitle: "Creatinofosfoquinase",
      numericValue: 562,
      valueText: "562",
      unit: "U/L",
      referenceText: "até 190 U/L",
      detailedReferenceText: null,
      referenceState: "elevado",
      confidence: 0.96,
      deltaPercent: 91,
      history: [
        { date: "2025-12-10", numericValue: 281, valueText: "281", outOfRange: true },
        { date: "2026-03-23", numericValue: 294, valueText: "294", outOfRange: true },
        { date: "2026-07-29", numericValue: 562, valueText: "562", outOfRange: true },
      ],
    },
    {
      id: "result-hdl",
      catalogCode: "HDL",
      name: "HDL-colesterol",
      subtitle: null,
      numericValue: 36,
      valueText: "36",
      unit: "mg/dL",
      referenceText: "acima de 40 mg/dL",
      detailedReferenceText: null,
      referenceState: "baixo",
      confidence: 0.94,
      deltaPercent: -5.26,
      history: [],
    },
    {
      id: "result-vitamin-d",
      catalogCode: "VITD",
      name: "Vitamina D",
      subtitle: "25-OH vitamina D",
      numericValue: 23.2,
      valueText: "23,2",
      unit: "ng/mL",
      referenceText: "20 a 60 ng/mL",
      detailedReferenceText: "Metas individualizadas devem considerar idade, risco de queda e orientação clínica.",
      referenceState: "limítrofe",
      confidence: 0.95,
      deltaPercent: null,
      history: [],
    },
  ],
  notes: [
    { id: "note-dht", title: "DHT", text: "Resultado confirmado em nova leitura da amostra.", confidence: 0.97 },
    { id: "note-vitamin-d", title: "Vitamina D", text: "Interpretar conforme o contexto clínico do paciente.", confidence: 0.94 },
  ],
  capabilities: {
    canOpenDocument: true,
    canViewHistory: true,
    canOpenCorrection: true,
  },
};

const scrollIntoView = vi.fn();

beforeEach(() => {
  scrollIntoView.mockReset();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test("move o foco do achado para o resultado, destaca temporariamente e limpa o timer", () => {
  vi.useFakeTimers();
  const setTimeoutSpy = vi.spyOn(window, "setTimeout");
  const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");
  const { unmount } = render(<ValidatedExamReport report={report} />);

  fireEvent.click(screen.getByRole("button", { name: /CPK.*Elevado/i }));

  const row = screen.getByRole("row", { name: /CPK.*562 U\/L/i });
  expect(row).toHaveFocus();
  expect(row).toHaveAttribute("data-highlighted", "true");
  expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
  expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 1_800);

  act(() => vi.advanceTimersByTime(1_800));
  expect(row).not.toHaveAttribute("data-highlighted");

  fireEvent.click(screen.getByRole("button", { name: /CPK.*Elevado/i }));
  const lastHighlightTimerIndex = setTimeoutSpy.mock.calls.map((call) => call[1]).lastIndexOf(1_800);
  const lastHighlightTimer = setTimeoutSpy.mock.results[lastHighlightTimerIndex]?.value;
  unmount();
  expect(clearTimeoutSpy).toHaveBeenCalledWith(lastHighlightTimer);
});

test("diferencia pelo material o mesmo exame medido no sangue e na urina", () => {
  const creatinine = (id: string, subtitle: string, valueText: string, numericValue: number): ClinicalExamReport["results"][number] => ({
    id,
    catalogCode: null,
    name: "CREATININA",
    subtitle,
    numericValue,
    valueText,
    unit: "mg/dL",
    referenceText: null,
    detailedReferenceText: null,
    referenceState: "normal",
    confidence: 1,
    deltaPercent: null,
    history: [{ date: "2026-10-24", numericValue, valueText, outOfRange: false }],
  });
  render(<ValidatedExamReport report={{
    ...report,
    findings: [{
      resultId: "creatinine-urine",
      name: "CREATININA",
      subtitle: "Urina",
      valueText: "400",
      unit: "mg/dL",
      referenceText: "22 a 328 mg/dL",
      referenceState: "elevado",
      deltaPercent: null,
    }],
    results: [
      creatinine("creatinine-serum", "Soro", "1,1", 1.1),
      { ...creatinine("creatinine-urine", "Urina", "400", 400), referenceState: "elevado" },
    ],
  }} />);

  const serum = screen.getByRole("row", { name: /CREATININA \(Soro\) 1,1 mg\/dL/i });
  const urine = screen.getByRole("row", { name: /CREATININA \(Urina\) 400 mg\/dL/i });
  expect(within(serum).getByText("Soro")).toBeInTheDocument();
  expect(within(urine).getByText("Urina")).toBeInTheDocument();
  const finding = screen.getByRole("button", { name: /CREATININA \(Urina\) 400 mg\/dL, Elevado/i });
  expect(within(finding).getByText("Urina")).toBeInTheDocument();
});

test("o laudo mostra só a própria coleta: sem coluna de histórico nem variação nos achados", () => {
  render(<ValidatedExamReport report={report} />);

  const table = screen.getByRole("table", { name: "Todos os resultados" });
  expect(within(table).getAllByRole("columnheader").map((header) => header.textContent))
    .toEqual(["Exame", "Resultado", "Referência"]);
  // A API ainda manda `history` e `deltaPercent` para a web anterior; esta tela não os lê mais.
  expect(screen.queryByText(/Histórico do paciente/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/anterior/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/281|294/)).not.toBeInTheDocument();
  expect(screen.queryByText(/\+91%/)).not.toBeInTheDocument();
});

test("leva ao comparativo entre coletas quando a página oferece a comparação", async () => {
  const user = userEvent.setup();
  const onCompare = vi.fn();
  const { rerender } = render(<ValidatedExamReport report={report} onCompare={onCompare} />);

  await user.click(screen.getByRole("button", { name: "Comparar com outras coletas" }));
  expect(onCompare).toHaveBeenCalledTimes(1);

  rerender(<ValidatedExamReport report={report} />);
  expect(screen.queryByRole("button", { name: "Comparar com outras coletas" })).not.toBeInTheDocument();

  // Laudo sem resultados estruturados não tem o que comparar.
  rerender(<ValidatedExamReport report={{ ...report, findings: [], results: [] }} onCompare={onCompare} />);
  expect(screen.queryByRole("button", { name: "Comparar com outras coletas" })).not.toBeInTheDocument();
});

test("mostra uma única nota quando toda confiança está ausente e não cria coluna", () => {
  const withoutConfidence: ClinicalExamReport = {
    ...report,
    results: report.results.map((result) => ({ ...result, confidence: null })),
  };
  render(<ValidatedExamReport report={withoutConfidence} />);

  expect(screen.getAllByText(/processamento não informou confiança/i)).toHaveLength(1);
  expect(screen.queryByRole("columnheader", { name: /confiança/i })).not.toBeInTheDocument();
  expect(screen.queryByText(/confiança não informada/i)).not.toBeInTheDocument();
});

test("comunica resultados elevados, baixos e limítrofes com texto além da cor", () => {
  render(<ValidatedExamReport report={report} />);
  expect(screen.getByRole("row", { name: /CPK.*562 U\/L.*Elevado/i })).toBeInTheDocument();
  expect(screen.getByRole("row", { name: /HDL-colesterol.*36 mg\/dL.*Baixo/i })).toBeInTheDocument();
  expect(screen.getByRole("row", { name: /Vitamina D.*23,2 ng\/mL.*Limítrofe/i })).toBeInTheDocument();
  expect(screen.getByText(/Vitamina D 23,2 ng\/mL/i)).toBeInTheDocument();
  expect(screen.getByText("confiança 96%")).toBeInTheDocument();
});

test.each([
  ["normal", "Normal", "lucide-circle-check"],
  ["indeterminado", "Sem classificação", "lucide-circle-question-mark"],
  ["elevado", "Elevado", "lucide-arrow-up"],
  ["baixo", "Baixo", "lucide-arrow-down"],
  ["limítrofe", "Limítrofe", "lucide-arrow-right"],
] as const)("exibe o estado %s com texto, ícone, tom e nome acessível", (referenceState, label, iconClass) => {
  render(
    <ValidatedExamReport
      report={{
        ...report,
        findings: [],
        results: [{ ...report.results[0], name: `Resultado ${label}`, referenceState }],
        notes: [],
      }}
    />,
  );

  const row = screen.getByRole("row", { name: new RegExp(`Resultado ${label}.*${label}`, "i") });
  const state = within(row).getByText(label);
  expect(state).toHaveAttribute("data-state", referenceState);
  expect(state.querySelector(`svg.${iconClass}`)).not.toBeNull();
});

test("traduz a categoria do contrato sem expor o enum bruto", () => {
  render(
    <ValidatedExamReport
      report={{
        ...report,
        category: "Laboratorio",
      }}
    />,
  );

  expect(screen.getByText("Laboratório")).toBeVisible();
  expect(screen.queryByText("Laboratorio")).not.toBeInTheDocument();
});

test("resume no cabeçalho quantos resultados estão fora da referência, sem conclusão clínica", () => {
  render(<ValidatedExamReport report={report} />);

  expect(screen.getByText("2 de 3 resultados fora da referência")).toBeVisible();
  expect(screen.queryByText(/^(Alterado|Sem alterações|Inconclusivo)/)).not.toBeInTheDocument();
});

test("informa quando nenhum resultado está fora da referência", () => {
  render(
    <ValidatedExamReport
      report={{
        ...report,
        findings: [],
        results: [{ ...report.results[0], referenceState: "normal" }],
      }}
    />,
  );

  expect(screen.getByText("Nenhum resultado fora da referência")).toBeVisible();
});

test("mantém achado limítrofe somente na faixa âmbar, sem duplicar no grid", () => {
  const borderlineFinding = {
    ...report.results[2],
    resultId: report.results[2].id,
    referenceState: "limítrofe" as const,
  };
  render(
    <ValidatedExamReport
      report={{ ...report, findings: [...report.findings, borderlineFinding] }}
    />,
  );

  expect(screen.getByRole("complementary", { name: "Resultados no limite da referência" })).toHaveTextContent("Vitamina D 23,2 ng/mL");
  expect(screen.queryByRole("button", { name: /Vitamina D.*no limite/i })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Achados 2" })).toBeInTheDocument();
});

test("renderiza achados estruturados uma única vez mesmo sem resultados", () => {
  const findingOnlyReport = {
    ...report,
    findings: [],
    structuredFindings: [
      {
        id: "finding-rhythm",
        key: "Ritmo",
        value: "Sinusal, sem alterações agudas",
        confidence: 0.94,
      },
    ],
    results: [],
    notes: [],
  } as ClinicalExamReport;

  render(<ValidatedExamReport report={findingOnlyReport} />);

  const findings = screen.getByRole("region", { name: "Achados" });
  expect(within(findings).getByText("Ritmo")).toBeVisible();
  expect(within(findings).getByText("Sinusal, sem alterações agudas")).toBeVisible();
  expect(screen.getAllByText("Ritmo")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Achados 1" })).toBeInTheDocument();
  expect(screen.getByText("Este laudo não possui resultados estruturados.")).toBeVisible();
  expect(screen.queryByText(/fora da referência$/i)).not.toBeInTheDocument();
});

test("remove achado estruturado derivado sem ocultar valor clínico distinto", () => {
  const combinedReport = {
    ...report,
    structuredFindings: [
      {
        id: "finding-cpk-derived",
        key: " cpk ",
        value: "562 U/L",
        confidence: 0.94,
      },
      {
        id: "finding-cpk-distinct",
        key: "CPK",
        value: "Macro-CPK detectada",
        confidence: 0.92,
      },
    ],
  } as ClinicalExamReport;

  render(<ValidatedExamReport report={combinedReport} />);

  expect(screen.queryByText("562 U/L", { exact: true })).not.toBeInTheDocument();
  expect(screen.getByText("Macro-CPK detectada")).toBeVisible();
  expect(screen.getByRole("button", { name: "Achados 3" })).toBeInTheDocument();
});

test("expande uma referência longa com estado anunciado", async () => {
  const user = userEvent.setup();
  render(<ValidatedExamReport report={report} />);
  const trigger = screen.getByRole("button", { name: "Ver metas por risco de Vitamina D" });

  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText(/Metas individualizadas/)).not.toBeInTheDocument();
  await user.click(trigger);
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText(/Metas individualizadas/)).toBeVisible();
});

test("mantém notas independentes e omite a seção quando não há notas", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<ValidatedExamReport report={report} />);
  const first = screen.getByRole("button", { name: "DHT" });
  const second = screen.getByRole("button", { name: "Vitamina D" });

  expect(first).toHaveAttribute("aria-expanded", "false");
  expect(second).toHaveAttribute("aria-expanded", "false");
  await user.click(first);
  expect(first).toHaveAttribute("aria-expanded", "true");
  expect(second).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByText(/nova leitura da amostra/i)).toBeVisible();
  expect(screen.getByText(/contexto clínico/i)).not.toBeVisible();

  rerender(<ValidatedExamReport report={{ ...report, notes: [] }} />);
  expect(screen.queryByRole("heading", { name: "Notas do laboratório" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Notas do laboratório/i })).not.toBeInTheDocument();
});

test("mantém o conteúdo das notas recolhidas no documento para impressão completa", () => {
  render(<ValidatedExamReport report={report} />);

  const body = screen.getByText(/nova leitura da amostra/i).closest("div");
  expect(body).toHaveAttribute("hidden");
  expect(screen.getByRole("button", { name: "DHT" })).toHaveAttribute("aria-expanded", "false");
});

test("fecha a aba provisória e mantém o relatório utilizável quando o documento falha", async () => {
  const tab = { location: { href: "" }, opener: {} as unknown, close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  const loadDocument = vi.fn().mockRejectedValue(new Error("storage key missing"));
  render(<ValidatedExamReport report={report} loadDocument={loadDocument} />);

  fireEvent.click(screen.getByRole("button", { name: /Abrir laudo original em nova aba/i }));

  expect(await screen.findByRole("alert")).toHaveTextContent("O laudo original está indisponível no momento.");
  expect(tab.close).toHaveBeenCalledOnce();
  expect(screen.getByRole("heading", { name: "Exames de rotina" })).toBeInTheDocument();
  expect(screen.queryByText("storage key missing")).not.toBeInTheDocument();
});

test("informa popup bloqueado sem buscar o documento nem tentar abrir outra aba", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  const loadDocument = vi.fn().mockResolvedValue(new Blob(["%PDF-1.7"], { type: "application/pdf" }));
  render(<ValidatedExamReport report={report} loadDocument={loadDocument} />);

  const trigger = screen.getByRole("button", { name: /Abrir laudo original em nova aba/i });
  fireEvent.click(trigger);

  expect(await screen.findByRole("alert")).toHaveTextContent("O laudo original está indisponível no momento.");
  expect(loadDocument).not.toHaveBeenCalled();
  expect(open).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledWith("about:blank", "_blank");
  expect(trigger).not.toBeDisabled();
  expect(screen.getByRole("heading", { name: "Exames de rotina" })).toBeInTheDocument();
});

test("abre o blob autenticado pela aba provisória retornável e revoga a URL", async () => {
  const tab = { location: { href: "" }, opener: {} as unknown, close: vi.fn() };
  const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:clinical-report");
  const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  let revokeCallback = () => undefined;
  const realSetTimeout = window.setTimeout.bind(window);
  vi.spyOn(window, "setTimeout").mockImplementation((handler, timeout, ...args) => {
    if (timeout === 60_000 && typeof handler === "function") {
      revokeCallback = () => handler();
      return 1;
    }
    return realSetTimeout(handler, timeout, ...args);
  });
  const loadDocument = vi.fn().mockResolvedValue(new Blob(["%PDF-1.7"], { type: "application/pdf" }));
  render(<ValidatedExamReport report={report} loadDocument={loadDocument} />);

  fireEvent.click(screen.getByRole("button", { name: /Abrir laudo original em nova aba/i }));

  await waitFor(() => expect(tab.location.href).toBe("blob:clinical-report"));
  expect(open).toHaveBeenNthCalledWith(1, "about:blank", "_blank");
  expect(tab.opener).toBeNull();
  revokeCallback();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:clinical-report");
});

test("preserva callbacks de histórico, correção e continuação da edição", async () => {
  const user = userEvent.setup();
  const onShowHistory = vi.fn();
  const onOpenCorrection = vi.fn();
  const onEditRevision = vi.fn();
  render(
    <ValidatedExamReport
      report={report}
      onShowHistory={onShowHistory}
      onOpenCorrection={onOpenCorrection}
      onEditRevision={onEditRevision}
    />,
  );

  const actions = screen.getByRole("region", { name: "Ações do laudo" });
  await user.click(within(actions).getByRole("button", { name: "Ver histórico de versões" }));
  await user.click(within(actions).getByRole("button", { name: "Continuar correção" }));
  await user.click(within(actions).getByRole("button", { name: "Corrigir valores" }));
  expect([onShowHistory.mock.calls.length, onEditRevision.mock.calls.length, onOpenCorrection.mock.calls.length]).toEqual([1, 1, 1]);
});

test("usa rolagem instantânea quando a pessoa prefere movimento reduzido", () => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  render(<ValidatedExamReport report={report} />);

  fireEvent.click(screen.getByRole("button", { name: /CPK.*Elevado/i }));

  expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "center" });

  scrollIntoView.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Todos os resultados 3" }));
  expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "start" });
});

test("expõe metadados e composição semântica do laudo", () => {
  render(<ValidatedExamReport report={report} />);
  expect(screen.getByRole("article", { name: "Exames de rotina" })).toBeInTheDocument();
  expect(screen.getByRole("navigation", { name: "Seções do laudo" })).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "Todos os resultados" })).toBeInTheDocument();
  expect(screen.getByText("Coleta").nextElementSibling).toHaveTextContent("29/07/2026 às 08:28");
  expect(screen.getByText("Emissão").nextElementSibling).toHaveTextContent("03/08/2026");
  expect(screen.getByText("Versão").nextElementSibling).toHaveTextContent("2");

  const findingsNav = screen.getByRole("button", { name: "Achados 2" });
  const resultsNav = screen.getByRole("button", { name: "Todos os resultados 3" });
  expect(findingsNav).toHaveAttribute("aria-current", "true");
  expect(resultsNav).not.toHaveAttribute("aria-current");
  fireEvent.click(resultsNav);
  expect(resultsNav).toHaveAttribute("aria-current", "true");
  expect(findingsNav).not.toHaveAttribute("aria-current");
});

test("acompanha o scroll natural na navegação local com aria-current", () => {
  let callback: IntersectionObserverCallback = () => undefined;
  const observe = vi.fn();
  const disconnect = vi.fn();
  class IntersectionObserverMock {
    root = null;
    rootMargin = "";
    thresholds: number[] = [];
    observe = observe;
    disconnect = disconnect;
    unobserve = vi.fn();
    takeRecords = vi.fn(() => []);

    constructor(nextCallback: IntersectionObserverCallback) {
      callback = nextCallback;
    }
  }
  Object.defineProperty(window, "IntersectionObserver", { configurable: true, value: IntersectionObserverMock });

  const { unmount } = render(<ValidatedExamReport report={report} />);
  const resultsSection = screen.getByRole("region", { name: "Todos os resultados" });
  act(() => callback([
    {
      target: resultsSection,
      isIntersecting: true,
      intersectionRatio: 0.8,
      boundingClientRect: { top: 120 },
    } as unknown as IntersectionObserverEntry,
  ], {} as IntersectionObserver));

  expect(screen.getByRole("button", { name: "Todos os resultados 3" })).toHaveAttribute("aria-current", "true");
  expect(screen.getByRole("button", { name: "Achados 2" })).not.toHaveAttribute("aria-current");
  expect(observe).toHaveBeenCalledWith(resultsSection);
  unmount();
  expect(disconnect).toHaveBeenCalledOnce();
  Reflect.deleteProperty(window, "IntersectionObserver");
});

test("resultado com faixa aplicada mostra a faixa e o critério, e sem referência deixa de ser indeterminado", () => {
  render(
    <ValidatedExamReport
      report={{
        ...report,
        findings: [],
        notes: [],
        results: [
          {
            ...report.results[0],
            id: "result-psa",
            name: "PSA total",
            referenceState: "normal",
            referenceText: "Inferior a 2,50 ng/mL",
            referenceCriterion: "Homens, até 60 anos",
            referenceSelection: "aplicada",
            referenceOptions: [
              { group: "Homens", label: "Até 60 anos", rangeText: "Inferior a 2,50 ng/mL", applied: true, relevant: false },
              { group: "Homens", label: "Acima de 60 anos", rangeText: "Inferior a 4,00 ng/mL", applied: false, relevant: false },
            ],
          },
          {
            ...report.results[0],
            id: "result-vpm",
            name: "VPM",
            referenceState: "indeterminado",
            referenceText: null,
          },
        ],
      }}
    />,
  );

  const psa = screen.getByRole("row", { name: /PSA total.*Normal/i });
  expect(within(psa).getByText("Inferior a 2,50 ng/mL")).toBeVisible();
  expect(within(psa).getByText("Homens, até 60 anos")).toBeVisible();
  // O nome acessível leva o analito (e o material, quando o laudo informa) para distinguir as linhas.
  expect(within(psa).getByRole("button", { name: /^Ver as 2 faixas do laudo de PSA total/ })).toHaveTextContent("Ver as 2 faixas do laudo");
  const vpm = screen.getByRole("row", { name: /VPM.*Sem referência/i });
  expect(within(vpm).getByText("Sem referência")).toHaveAttribute("data-state", "indeterminado");
  expect(within(vpm).getByText("Não informada")).toBeVisible();
});

test("laudo que diverge do cadastro avisa acima da tabela e só oferece aplicar a quem pode corrigir", async () => {
  const user = userEvent.setup();
  const onApply = vi.fn().mockResolvedValue(undefined);
  const diverging = {
    ...report,
    referenceContext: { patientMismatch: true, pendingCount: 1, registrationApplied: false },
    results: [{
      ...report.results[0],
      referenceState: "indeterminado" as const,
      referenceText: null,
      referenceSelection: "divergente" as const,
      referenceOptions: [
        { group: null, label: "Homens", rangeText: "23,9 a 336,2 ng/mL", applied: false, relevant: false },
        { group: null, label: "Mulheres", rangeText: "11,0 a 306,8 ng/mL", applied: false, relevant: false },
      ],
    }],
  };
  const { rerender } = render(
    <ValidatedExamReport
      report={{ ...diverging, capabilities: { ...report.capabilities, canOpenCorrection: true } }}
      onApplyRegistrationReference={onApply}
    />,
  );

  const notice = screen.getByRole("complementary", { name: "Faixas de referência e cadastro do paciente" });
  expect(notice).toHaveTextContent("As faixas por sexo e idade não foram aplicadas a 1 resultado.");
  expect(screen.getByText("Faixa por sexo e idade não aplicada")).toBeVisible();
  expect(screen.getByText("Sem classificação")).toBeVisible();
  await user.click(within(notice).getByRole("button", { name: "Aplicar faixas pelo cadastro" }));
  expect(onApply).toHaveBeenCalledTimes(1);

  rerender(
    <ValidatedExamReport
      report={{ ...diverging, capabilities: { ...report.capabilities, canOpenCorrection: false } }}
      onApplyRegistrationReference={onApply}
    />,
  );
  expect(screen.getByRole("complementary", { name: "Faixas de referência e cadastro do paciente" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Aplicar faixas pelo cadastro" })).not.toBeInTheDocument();
});

test("falha ao aplicar as faixas pelo cadastro aparece no aviso e o laudo continua na tela", async () => {
  const user = userEvent.setup();
  render(
    <ValidatedExamReport
      report={{
        ...report,
        capabilities: { ...report.capabilities, canOpenCorrection: true },
        referenceContext: { patientMismatch: true, pendingCount: 2, registrationApplied: false },
      }}
      onApplyRegistrationReference={() => Promise.reject(new Error("O exame foi alterado por outro usuário. Recarregue os dados atuais."))}
    />,
  );

  await user.click(screen.getByRole("button", { name: "Aplicar faixas pelo cadastro" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("O exame foi alterado por outro usuário.");
  expect(screen.getByRole("table", { name: "Todos os resultados" })).toBeVisible();
});
