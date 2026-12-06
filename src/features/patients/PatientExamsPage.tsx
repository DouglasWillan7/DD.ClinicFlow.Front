import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { ApiError } from "../../api/client";
import type {
  ClassifyExamRequest,
  DiscardFailedExamRequest,
  ExamListFilters,
  ApplyExamReferenceContextRequest,
  OpenExamRevisionRequest,
  PatientDemographic,
  PatientExamDetail,
  SaveExamRevisionRequest,
  ValidateExamRevisionRequest,
} from "../../api/types";
import { useSearchParams } from "../../app/navigation";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { ErrorBlock, LoadingBlock } from "../../components/Feedback";
import { Field } from "../../components/Field";
import { useClinicTimeZone } from "../clinic/clinicTimeZone";
import { ExamComparisonPanel } from "./exams/ExamComparisonPanel";
import { ExamDetailPanel } from "./exams/ExamDetailPanel";
import { ExamListPanel } from "./exams/ExamListPanel";
import { ExamPager } from "./exams/ExamPager";
import type { ExamsView } from "./exams/ExamsPanelHeader";
import { clinicalReportKeys, useClinicalExamReport } from "./exams/clinicalReportQueries";
import { flattenExamPages } from "./exams/examList";
import { openExamDocumentInNewTab } from "./exams/examDocument";
import {
  type ExamAnalysisAvailabilityTransport,
  examKeys,
  examListSearchParams,
  normalizeExamAnalysisAvailability,
  normalizePatientExamDetail,
  normalizePatientExamPage,
  type PatientExamDetailTransport,
  type PatientExamPageTransport,
  toExamCategoryApi,
} from "./exams/examQueries";
import { useExamRealtimeView } from "./exams/ExamRealtimeProvider";
import { ExamRevisionEditor } from "./exams/ExamRevisionEditor";
import { ExamUploadComposer } from "./exams/ExamUploadComposer";
import { PatientHeader } from "./PatientHeader";
import { ClinicalAccessNotice } from "./ClinicalAccessNotice";
import { isClinicalAccessDenied } from "./patientClinicalAccess";
import styles from "./PatientExamsPage.module.css";

const initialFilters: ExamListFilters = {
  search: "",
  statuses: [],
  categories: [],
  includeCancelled: false,
};

export function PatientExamsPage({ patientId }: { patientId: string }) {
  const { request, requestBlob } = useAuth();
  const timeZone = useClinicTimeZone();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState({ ...initialFilters });
  const [openingCorrection, setOpeningCorrection] = useState(false);
  // Exame validado com correção em rascunho: o laudo validado continua sendo a tela padrão, e o
  // editor da correção abre a pedido ("Continuar correção", iniciar correção, aplicar faixas).
  const [correctingExamId, setCorrectingExamId] = useState<string | null>(null);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [attachedExamId, setAttachedExamId] = useState<string | null>(null);
  const selectedExamId = params.get("exame");
  // A aba tem duas vistas: os laudos um a um e o comparativo entre coletas. A vista fica na URL
  // para o Voltar de um laudo aberto pelo comparativo devolver o comparativo.
  const view: ExamsView = params.get("vista") === "comparativo" ? "comparativo" : "laudos";
  const comparisonExamId = params.get("laudo");

  const patient = useQuery({
    queryKey: ["patients", patientId],
    queryFn: () => request<PatientDemographic>(`/patients/${patientId}`),
  });

  const list = useInfiniteQuery({
    queryKey: examKeys.list(patientId, filters),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query = examListSearchParams(filters, pageParam).toString();
      const payload = await request<PatientExamPageTransport>(`/exams/patients/${patientId}${query ? `?${query}` : ""}`);
      return normalizePatientExamPage(payload);
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });

  const detail = useQuery({
    queryKey: examKeys.detail(selectedExamId ?? "none"),
    enabled: Boolean(selectedExamId),
    queryFn: async () => normalizePatientExamDetail(await request<PatientExamDetailTransport>(`/exams/${selectedExamId}`)),
  });
  const selected = detail.data;
  const correctingValidated = selected?.status === "Validado" && correctingExamId === selected.id;
  const setCorrecting = (value: boolean) => setCorrectingExamId(value ? selectedExamId : null);

  // Enquanto o modal de anexo acompanha a extração, o detalhe é buscado por conta
  // própria: o realtime invalida esta chave e o intervalo cobre queda de conexão.
  const attached = useQuery({
    queryKey: examKeys.detail(attachedExamId ?? "none"),
    enabled: Boolean(attachedExamId),
    queryFn: async () => normalizePatientExamDetail(await request<PatientExamDetailTransport>(`/exams/${attachedExamId}`)),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "Pendente" || status === "Processando" ? 5_000 : false;
    },
  });

  // Perguntado antes de oferecer a análise, para o envio não prometer o que vai falhar. Se a
  // consulta falhar, a opção segue liberada: o backend guarda o documento de qualquer jeito.
  const analysisAvailability = useQuery({
    queryKey: examKeys.analysisAvailability,
    queryFn: async () => normalizeExamAnalysisAvailability(
      await request<ExamAnalysisAvailabilityTransport>("/exams/analysis-availability"),
    ),
  });

  const openListDocument = useCallback(
    (examId: string) => openExamDocumentInNewTab(() => requestBlob(`/exams/${examId}/document`)),
    [requestBlob],
  );

  const loadSelectedDocument = useCallback(() => {
    if (!selectedExamId) return Promise.reject(new Error("Exame não selecionado."));
    return requestBlob(`/exams/${selectedExamId}/document`);
  }, [requestBlob, selectedExamId]);

  const pages = useMemo(() => list.data?.pages ?? [], [list.data?.pages]);
  const visibleExams = useMemo(() => flattenExamPages(pages), [pages]);
  const selectedListStatus = visibleExams.find((exam) => exam.id === selectedExamId)?.status;
  const clinicalReport = useClinicalExamReport(
    selectedExamId,
    selected?.status === "Validado" || selectedListStatus === "Validado",
  );

  const pageCapabilities = pages[0]?.capabilities ?? { canAttachDocument: false };

  // Anterior e próximo seguem a ordem da tabela, com os filtros que estiverem aplicados.
  const selectedIndex = selectedExamId ? visibleExams.findIndex((exam) => exam.id === selectedExamId) : -1;
  const previousExam = selectedIndex > 0 ? visibleExams[selectedIndex - 1] : null;
  const nextExam = selectedIndex >= 0 ? visibleExams[selectedIndex + 1] ?? null : null;

  // Abrir um exame troca a tabela pelo exame: quem abre pela tabela ou volta para ela ganha uma
  // entrada no histórico, para o Voltar do navegador devolver a tabela. O resto substitui a atual.
  const selectExam = useCallback((examId: string | null, { push = false }: { push?: boolean } = {}) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (examId) next.set("exame", examId);
      else next.delete("exame");
      next.delete("acao");
      return next;
    }, { replace: !push });
  }, [setParams]);
  const openExam = useCallback((examId: string) => selectExam(examId, { push: true }), [selectExam]);

  const changeView = useCallback((next: ExamsView) => {
    setParams((previous) => {
      const params = new URLSearchParams(previous);
      if (next === "comparativo") params.set("vista", "comparativo");
      else params.delete("vista");
      params.delete("laudo");
      return params;
    }, { replace: true });
  }, [setParams]);

  /** Do laudo aberto para o comparativo, só com os exames dele. */
  const compareExam = useCallback((examId: string) => {
    setParams((previous) => {
      const params = new URLSearchParams(previous);
      params.delete("exame");
      params.delete("acao");
      params.set("vista", "comparativo");
      params.set("laudo", examId);
      return params;
    });
  }, [setParams]);

  const clearComparisonExam = useCallback(() => {
    setParams((previous) => {
      const params = new URLSearchParams(previous);
      params.delete("laudo");
      return params;
    }, { replace: true });
  }, [setParams]);

  const openAttach = useCallback(() => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("acao", "anexar");
      return next;
    }, { replace: true });
  }, [setParams]);

  const closeAttach = useCallback(() => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete("acao");
      return next;
    }, { replace: true });
  }, [setParams]);

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: examKeys.patient(patientId) });
    void queryClient.invalidateQueries({ queryKey: examKeys.analysisAvailability });
  }, [patientId, queryClient]);

  const complete = useCallback((exam: PatientExamDetail) => {
    queryClient.setQueryData(examKeys.detail(exam.id), exam);
    selectExam(exam.id);
    invalidate();
    if (exam.status === "Validado") {
      void queryClient.invalidateQueries({ queryKey: clinicalReportKeys.report(exam.id), refetchType: "all" });
      void queryClient.invalidateQueries({ queryKey: clinicalReportKeys.summary(patientId), refetchType: "all" });
    }
  }, [invalidate, patientId, queryClient, selectExam]);

  const poll = useCallback(() => {
    void list.refetch();
    if (selectedExamId) void detail.refetch();
  }, [detail, list, selectedExamId]);

  useExamRealtimeView({
    patientId,
    patientName: patient.data?.name ?? "Paciente",
    exams: visibleExams.map(({ id, name, status }) => ({ id, name, status })),
    onPoll: poll,
    onSelectExam: openExam,
  });

  async function uploadExam(body: FormData, signal: AbortSignal) {
    return normalizePatientExamDetail(await request<PatientExamDetailTransport>(`/exams/patients/${patientId}/documents`, { method: "POST", body, signal }));
  }

  /** Reprocessa uma análise que falhou ou pede a análise de um documento só guardado. */
  async function reprocessExam() {
    if (!selectedExamId) return;
    const examId = selectedExamId;
    try {
      // A resposta é um resumo (`ReprocessExamResult`), não o detalhe: o detalhe é recarregado.
      await request<unknown>(`/exams/${examId}/reprocess`, { method: "POST" });
    } finally {
      // Recusa por indisponibilidade da IA muda o que a tela deve oferecer em seguida.
      void queryClient.invalidateQueries({ queryKey: examKeys.analysisAvailability });
    }
    await queryClient.invalidateQueries({ queryKey: examKeys.detail(examId) });
    void queryClient.invalidateQueries({ queryKey: examKeys.patient(patientId) });
  }

  async function discardFailedExam() {
    if (!selectedExamId || !detail.data) throw new Error("Exame não selecionado.");
    const examId = selectedExamId;
    const body: DiscardFailedExamRequest = { expectedVersion: detail.data.version };
    await request<PatientExamDetailTransport>(`/exams/${examId}/discard`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    queryClient.removeQueries({ queryKey: examKeys.detail(examId) });
    void queryClient.invalidateQueries({ queryKey: examKeys.patient(patientId) });
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete("exame");
      next.set("acao", "anexar");
      return next;
    }, { replace: true });
  }

  async function saveDraft(value: SaveExamRevisionRequest) {
    if (!selectedExamId) throw new Error("Exame não selecionado.");
    return normalizePatientExamDetail(await request<PatientExamDetailTransport>(`/exams/${selectedExamId}/revision`, {
      method: "PUT",
      body: JSON.stringify(value),
    }));
  }

  async function validateRevision(value: ValidateExamRevisionRequest) {
    if (!selectedExamId) throw new Error("Exame não selecionado.");
    return normalizePatientExamDetail(await request<PatientExamDetailTransport>(`/exams/${selectedExamId}/validate`, {
      method: "POST",
      body: JSON.stringify(value),
    }));
  }

  async function classifyExam(value: ClassifyExamRequest) {
    if (!selectedExamId) throw new Error("Exame não selecionado.");
    return normalizePatientExamDetail(await request<PatientExamDetailTransport>(`/exams/${selectedExamId}/classification`, {
      method: "PUT",
      body: JSON.stringify({ ...value, category: toExamCategoryApi(value.category) }),
    }));
  }

  /** O laudo diverge do cadastro e o médico manda aplicar as faixas pelo cadastro. */
  async function applyRegistrationReference() {
    if (!selectedExamId || !detail.data) throw new Error("Exame não selecionado.");
    const body: ApplyExamReferenceContextRequest = { expectedVersion: detail.data.version };
    return normalizePatientExamDetail(await request<PatientExamDetailTransport>(
      `/exams/${selectedExamId}/reference-context/apply`,
      { method: "POST", body: JSON.stringify(body) },
    ));
  }

  async function openCorrection() {
    if (!selectedExamId || !detail.data) return;
    if (!correctionReason.trim()) {
      setCorrectionError("Explique o motivo da correção.");
      return;
    }
    setCorrectionError(null);
    const body: OpenExamRevisionRequest = { correctionReason: correctionReason.trim(), expectedVersion: detail.data.version };
    try {
      const result = normalizePatientExamDetail(await request<PatientExamDetailTransport>(`/exams/${selectedExamId}/revisions`, { method: "POST", body: JSON.stringify(body) }));
      setOpeningCorrection(false);
      setCorrectionReason("");
      setCorrecting(true);
      complete(result);
    } catch (error) {
      setCorrectionError(error instanceof Error ? error.message : "Não foi possível iniciar a correção.");
    }
  }

  if (patient.isLoading) {
    return (
      <div className={styles.initialLoading} role="status">
        <span>Carregando paciente e exames…</span>
        <i data-testid={selectedExamId ? "exam-detail-initial-skeleton" : "exam-list-initial-skeleton"} aria-hidden="true" />
      </div>
    );
  }
  if (patient.isError || !patient.data) {
    return <ErrorBlock message={patient.error instanceof ApiError && patient.error.status === 404 ? "Este paciente não existe ou não está no seu escopo de atendimento." : "Não foi possível carregar o paciente."} retry={() => void patient.refetch()} />;
  }

  const person = patient.data;

  if (isClinicalAccessDenied(list.error)) {
    return (
      <div className={styles.content}>
        <PatientHeader patient={person} activeSection="exams" />
        <ClinicalAccessNotice
          patientId={patientId}
          onRetry={() => void list.refetch()}
        />
      </div>
    );
  }

  return (
    <div className={styles.content}>
      <PatientHeader patient={person} activeSection="exams" />

      <ExamUploadComposer
        canAttachDocument={pageCapabilities.canAttachDocument}
        open={params.get("acao") === "anexar"}
        patientName={person.name}
        trackedExam={attached.data ?? null}
        analysisAvailability={analysisAvailability.data ?? null}
        onUpload={uploadExam}
        onTrackChange={(examId) => {
          setAttachedExamId(examId);
          if (examId) invalidate();
        }}
        onOpenExam={openExam}
        onClose={closeAttach}
      />

      {!selectedExamId && view === "comparativo" ? (
        <ExamComparisonPanel
          patientId={patientId}
          patientName={person.name}
          scopeExamId={comparisonExamId}
          scopeExamName={visibleExams.find((exam) => exam.id === comparisonExamId)?.name ?? null}
          canAttachDocument={pageCapabilities.canAttachDocument}
          onClearScope={clearComparisonExam}
          onOpenExam={openExam}
          onViewChange={changeView}
          onAttach={openAttach}
        />
      ) : !selectedExamId ? (
        <ExamListPanel timeZone={timeZone} onViewChange={changeView} pages={pages} capabilities={pageCapabilities} filters={filters} isLoading={list.isLoading} error={list.error instanceof Error ? list.error : null} isFetchingNextPage={list.isFetchingNextPage} hasNextPage={list.hasNextPage} onFiltersChange={setFilters} onSelect={openExam} onLoadMore={() => void list.fetchNextPage()} onRetry={() => void list.refetch()} onAttach={openAttach} onOpenDocument={openListDocument} />
      ) : (
        <div className={styles.openExam}>
          <ExamPager
            position={selectedIndex < 0 ? null : { index: selectedIndex, total: list.hasNextPage ? null : visibleExams.length }}
            onBack={() => selectExam(null, { push: true })}
            onPrevious={previousExam ? () => selectExam(previousExam.id) : undefined}
            onNext={nextExam ? () => selectExam(nextExam.id) : undefined}
          />
          {detail.isLoading ? (
            <section className={styles.detailFeedback}><LoadingBlock label="Carregando o exame…" /></section>
          ) : detail.isError || !selected ? (
            <section className={styles.detailFeedback}><ErrorBlock message="Não foi possível carregar este exame." retry={() => void detail.refetch()} /></section>
          ) : (selected.status === "Em revisão" || correctingValidated) && selected.draftRevision && selected.capabilities.canEditRevision ? (
            <ExamRevisionEditor
              exam={selected}
              loadDocument={loadSelectedDocument}
              onClassify={classifyExam}
              onSaveDraft={saveDraft}
              onValidate={validateRevision}
              onDiscard={discardFailedExam}
              onCompleted={complete}
              onReload={() => void detail.refetch()}
              onApplyRegistrationReference={applyRegistrationReference}
            />
          ) : (
            <>
              <ExamDetailPanel exam={selected} timeZone={timeZone} report={selected.status === "Validado" ? clinicalReport.data : undefined} loadDocument={loadSelectedDocument} analysisAvailability={analysisAvailability.data ?? null} onRetry={reprocessExam} onDiscard={discardFailedExam} onReload={() => void detail.refetch()} onOpenCorrection={() => setOpeningCorrection(true)} onEditRevision={() => setCorrecting(true)} onApplyRegistrationReference={async () => {
                const applied = await applyRegistrationReference();
                // Em exame validado a aplicação abre uma correção: o médico confere e valida no editor.
                setCorrecting(true);
                complete(applied);
              }} onShowHistory={() => setHistoryOpen((value) => !value)} onCompare={() => compareExam(selected.id)} />
              {selected.status === "Validado" && clinicalReport.isLoading ? (
                <section className={styles.detailFeedback}><LoadingBlock label="Carregando laudo validado…" /></section>
              ) : null}
              {selected.status === "Validado" && clinicalReport.isError ? (
                <section className={styles.detailFeedback}><ErrorBlock message="Não foi possível carregar o laudo validado." retry={() => void clinicalReport.refetch()} /></section>
              ) : null}
              {historyOpen ? <p className={styles.historyNote} role="status">Versões anteriores permanecem preservadas no prontuário.</p> : null}
              {openingCorrection ? <section className={styles.correctionComposer} role="region" aria-label="Iniciar correção"><Field id="exam-correction-reason" label="Motivo da correção" value={correctionReason} error={correctionError ?? undefined} onChange={(event) => setCorrectionReason(event.target.value)} /><div><Button type="button" variant="ghost" onClick={() => setOpeningCorrection(false)}>Fechar</Button><Button type="button" onClick={() => void openCorrection()}>Iniciar correção</Button></div></section> : null}
            </>
          )}
        </div>
      )}
    </div>
  );
}
