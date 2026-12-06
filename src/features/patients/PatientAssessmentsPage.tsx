import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Plus, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ApiError } from "../../api/client";
import type {
  AssessmentParameterSet,
  BodyAssessment,
  PatientDemographic,
} from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { ErrorBlock, LoadingBlock } from "../../components/Feedback";
import { AssessmentParametersDialog } from "./AssessmentParametersDialog";
import { AssessmentsChart } from "./AssessmentsChart";
import { AssessmentsTable } from "./AssessmentsTable";
import type { MeasurementPayload } from "./assessmentForm";
import { buildMetrics, buildRows, buildSeries, formatPeriod } from "./assessmentMetrics";
import {
  allParameters,
  assessmentParametersKey,
  columnParameters,
  formParameters,
  heightParameterId,
  listInPortuguese,
  outsideWithData,
  parameterColors,
  tableNote,
  unknownParameterIds,
} from "./assessmentParameters";
import { latestAssessment, latestValue } from "./bodyAssessments";
import { NewAssessmentDialog } from "./NewAssessmentDialog";
import { ClinicalAccessNotice } from "./ClinicalAccessNotice";
import { isClinicalAccessDenied } from "./patientClinicalAccess";
import { PatientHeader } from "./PatientHeader";
import styles from "./PatientAssessmentsPage.module.css";

type View = "tabela" | "grafico";
type ChartMode = "agrupado" | "individual";

export function PatientAssessmentsPage({ patientId }: { patientId: string }) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>("tabela");
  const [chartMode, setChartMode] = useState<ChartMode>("agrupado");
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [parametersOpen, setParametersOpen] = useState(false);
  // Parâmetros fora da lista do médico que ele pediu para ver; o pedido vale para este paciente.
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  const revealOutside = revealedFor === patientId;

  const patient = useQuery({
    queryKey: ["patients", patientId],
    queryFn: () => request<PatientDemographic>(`/patients/${patientId}`),
  });
  const assessments = useQuery({
    queryKey: ["patients", patientId, "assessments"],
    queryFn: () => request<BodyAssessment[]>(`/assessments/patients/${patientId}`),
  });
  // A lista de parâmetros é do médico, não do paciente: uma leitura serve a todos.
  const parameters = useQuery({
    queryKey: assessmentParametersKey,
    queryFn: () => request<AssessmentParameterSet>("/assessments/parameters"),
  });

  function invalidate() {
    void queryClient.invalidateQueries({
      queryKey: ["patients", patientId, "assessments"],
    });
  }

  const create = useMutation({
    mutationFn: (payload: {
      assessedOn: string;
      measurements: MeasurementPayload[];
    }) =>
      request<BodyAssessment>(`/assessments/patients/${patientId}`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setDialogOpen(false);
      setView("tabela");
      invalidate();
    },
  });

  const remove = useMutation({
    mutationFn: (assessmentId: string) =>
      request<void>(`/assessments/${assessmentId}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });

  const list = useMemo(() => assessments.data ?? [], [assessments.data]);
  const set = parameters.data;
  const outside = useMemo(() => (set ? outsideWithData(set, list) : []), [set, list]);
  const columns = useMemo(
    () => (set ? [...columnParameters(set), ...(revealOutside ? outside : [])] : []),
    [set, outside, revealOutside],
  );
  const colors = useMemo(() => parameterColors(set ? allParameters(set) : []), [set]);
  const metrics = useMemo(() => buildMetrics(columns, colors), [columns, colors]);
  const rows = useMemo(() => buildRows(list, metrics), [list, metrics]);
  const series = useMemo(() => buildSeries(list, metrics), [list, metrics]);
  const activeSeries = series.filter((item) => !hidden.has(item.metric.id));
  const period = formatPeriod(list);
  const previous = latestAssessment(list);

  // Medição de um parâmetro que a lista carregada não conhece: um colega o criou depois.
  // Uma releitura por conjunto de ids basta; se continuar desconhecido, não insiste.
  const unknown = set ? unknownParameterIds(set, list).join(",") : "";
  const refetchedFor = useRef("");
  useEffect(() => {
    if (!unknown || refetchedFor.current === unknown) return;
    refetchedFor.current = unknown;
    void queryClient.invalidateQueries({ queryKey: assessmentParametersKey });
  }, [unknown, queryClient]);

  function toggleMetric(id: string) {
    setHidden((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (patient.isLoading) return <LoadingBlock label="Carregando o paciente…" />;

  if (patient.isError || !patient.data) {
    return (
      <ErrorBlock
        message={
          patient.error instanceof ApiError && patient.error.status === 404
            ? "Este paciente não existe ou não está no seu escopo de atendimento."
            : "Não foi possível carregar o paciente."
        }
        retry={() => void patient.refetch()}
      />
    );
  }

  const person = patient.data;
  if (isClinicalAccessDenied(assessments.error)) {
    return (
      <div className={styles.content}>
        <PatientHeader patient={person} activeSection="assessments" />
        <ClinicalAccessNotice
          patientId={patientId}
          onRetry={() => void assessments.refetch()}
        />
      </div>
    );
  }

  // Tirar um parâmetro da lista nunca esconde um dado que existe: a tela avisa e deixa mostrar.
  const outsideNotice =
    outside.length > 0 ? (
      <p className={styles.tableNote}>
        {listInPortuguese(outside.map((parameter) => parameter.name))}{" "}
        {outside.length === 1
          ? "está fora dos seus parâmetros e tem"
          : "estão fora dos seus parâmetros e têm"}{" "}
        medições neste paciente.{" "}
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => setRevealedFor(revealOutside ? null : patientId)}
        >
          {revealOutside ? "Ocultar da tabela" : "Mostrar na tabela"}
        </button>
      </p>
    ) : null;

  return (
    <div className={styles.content}>
      <PatientHeader patient={person} activeSection="assessments" />

      <section className={styles.panel} aria-labelledby="avaliacoes-titulo">
        <header className={styles.panelHeader}>
          <div className={styles.panelHeading}>
            <h2 id="avaliacoes-titulo" className={styles.panelTitle}>
              Avaliações físicas
            </h2>
            <p className={styles.panelMeta}>
              {list.length === 0
                ? "Nenhuma avaliação registrada"
                : `${list.length} ${list.length === 1 ? "avaliação" : "avaliações"}${period ? ` · ${period}` : ""}`}
            </p>
          </div>

          <div
            className={styles.segmented}
            role="group"
            aria-label="Formato de visualização"
          >
            <button
              type="button"
              className={clsx(styles.segment, view === "tabela" && styles.segmentOn)}
              aria-pressed={view === "tabela"}
              onClick={() => setView("tabela")}
            >
              Tabela
            </button>
            <button
              type="button"
              className={clsx(styles.segment, view === "grafico" && styles.segmentOn)}
              aria-pressed={view === "grafico"}
              onClick={() => setView("grafico")}
            >
              Gráfico
            </button>
          </div>

          <Button
            type="button"
            variant="secondary"
            disabled={!set}
            onClick={() => setParametersOpen(true)}
          >
            <SlidersHorizontal size={17} aria-hidden="true" />
            Parâmetros
          </Button>

          <Button type="button" disabled={!set} onClick={() => setDialogOpen(true)}>
            <Plus size={17} aria-hidden="true" />
            Nova avaliação
          </Button>
        </header>

        {assessments.isLoading || parameters.isLoading ? (
          <LoadingBlock label="Carregando avaliações…" />
        ) : assessments.isError ? (
          <ErrorBlock
            message="Não foi possível carregar as avaliações."
            retry={() => void assessments.refetch()}
          />
        ) : parameters.isError || !set ? (
          <ErrorBlock
            message="Não foi possível carregar os parâmetros da avaliação."
            retry={() => void parameters.refetch()}
          />
        ) : list.length === 0 ? (
          <p className={styles.empty}>
            A primeira avaliação aparece aqui e passa a servir de base para as variações seguintes.
          </p>
        ) : view === "tabela" ? (
          <AssessmentsTable
            rows={rows}
            metrics={metrics}
            note={
              <>
                <p className={styles.tableNote}>{tableNote(columns)}</p>
                {outsideNotice}
              </>
            }
            patientName={person.name}
            onRemove={(id) => remove.mutate(id)}
            removing={remove.isPending}
          />
        ) : (
          <>
            <div className={styles.chartControls}>
              <div
                className={styles.segmented}
                role="group"
                aria-label="Modo do gráfico"
              >
                <button
                  type="button"
                  className={clsx(
                    styles.segment,
                    chartMode === "agrupado" && styles.segmentOn,
                  )}
                  aria-pressed={chartMode === "agrupado"}
                  onClick={() => setChartMode("agrupado")}
                >
                  Agrupado
                </button>
                <button
                  type="button"
                  className={clsx(
                    styles.segment,
                    chartMode === "individual" && styles.segmentOn,
                  )}
                  aria-pressed={chartMode === "individual"}
                  onClick={() => setChartMode("individual")}
                >
                  Individual
                </button>
              </div>

              <span className={styles.controlsDivider} aria-hidden="true" />

              <div className={styles.chips} role="group" aria-label="Métricas exibidas">
                {metrics.map((metric) => {
                  const on = !hidden.has(metric.id);
                  return (
                    <button
                      key={metric.id}
                      type="button"
                      className={clsx(styles.chip, on && styles.chipOn)}
                      style={{ "--metric-color": metric.color } as CSSProperties}
                      aria-pressed={on}
                      onClick={() => toggleMetric(metric.id)}
                    >
                      <span className={styles.chipDot} aria-hidden="true" />
                      {metric.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {activeSeries.length === 0 ? (
              <p className={styles.empty}>
                Selecione ao menos uma métrica acima para visualizar o gráfico.
              </p>
            ) : (
              <AssessmentsChart
                mode={chartMode}
                series={activeSeries}
                assessments={[...list].sort((a, b) =>
                  a.assessedOn.localeCompare(b.assessedOn),
                )}
              />
            )}
            {outsideNotice}
          </>
        )}

        {remove.isError ? (
          <p className={styles.formError} role="alert">
            {remove.error instanceof ApiError
              ? remove.error.message
              : "Não foi possível remover a avaliação."}
          </p>
        ) : null}
      </section>

      <NewAssessmentDialog
        open={dialogOpen && Boolean(set)}
        patientName={person.name}
        parameters={set ? formParameters(set) : []}
        previous={previous}
        previousHeightCm={set ? latestValue(list, heightParameterId(set)) : null}
        pending={create.isPending}
        serverError={
          create.isError
            ? create.error instanceof ApiError
              ? create.error.message
              : "Não foi possível salvar a avaliação."
            : null
        }
        onClose={() => {
          create.reset();
          setDialogOpen(false);
        }}
        onSubmit={(payload) => create.mutate(payload)}
      />

      {parametersOpen && set ? (
        <AssessmentParametersDialog set={set} onClose={() => setParametersOpen(false)} />
      ) : null}
    </div>
  );
}
