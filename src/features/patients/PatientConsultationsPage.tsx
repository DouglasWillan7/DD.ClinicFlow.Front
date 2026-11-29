import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { formatInTimeZone } from "date-fns-tz";
import { ArrowLeft, ClipboardList } from "lucide-react";
import { useState } from "react";
import { ApiError } from "../../api/client";
import type {
  Appointment,
  PatientConsultation,
  PatientConsultationList,
  PatientDemographic,
} from "../../api/types";
import { useNavigate, useSearchParams } from "../../app/navigation";
import { useAuth } from "../../auth/AuthProvider";
import { can } from "../../auth/permissions";
import { Button } from "../../components/Button";
import { ErrorBlock, LoadingBlock } from "../../components/Feedback";
import { useClinicTimeZone } from "../clinic/clinicTimeZone";
import { ClinicalAccessNotice } from "./ClinicalAccessNotice";
import { ConsultationDetailPanel } from "./consultations/ConsultationDetailPanel";
import { ConsultationListPanel } from "./consultations/ConsultationListPanel";
import { type ConsultationFilter, consultationKeys } from "./consultations/consultationQueries";
import { usePatientClinicalSummary } from "./exams/clinicalReportQueries";
import { isClinicalAccessDenied } from "./patientClinicalAccess";
import { PatientHeader } from "./PatientHeader";
import styles from "./PatientConsultationsPage.module.css";

const emptyItems: PatientConsultation[] = [];

/**
 * Aba Atendimentos do prontuário: as consultas do paciente com o médico logado, em qualquer
 * estado, e os atendimentos já realizados por colegas da clínica. É daqui que o médico inicia o
 * atendimento de uma consulta confirmada.
 */
export function PatientConsultationsPage({ patientId }: { patientId: string }) {
  const { request, session } = useAuth();
  const timeZone = useClinicTimeZone();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<ConsultationFilter>("all");
  const selectedId = params.get("atendimento");
  const listKey = consultationKeys.patient(patientId);

  const patient = useQuery({
    queryKey: ["patients", patientId],
    queryFn: () => request<PatientDemographic>(`/patients/${patientId}`),
  });
  const list = useQuery({
    queryKey: listKey,
    queryFn: () => request<PatientConsultationList>(`/consultations/patients/${patientId}`),
  });
  // Só alimenta as ações de exame do cabeçalho, que são as mesmas em todas as abas do paciente.
  const clinicalSummary = usePatientClinicalSummary(patientId);

  const start = useMutation({
    mutationFn: (appointmentId: string) =>
      request<Appointment>(`/appointments/${appointmentId}/start`, { method: "POST" }),
    onSuccess: (appointment) => {
      queryClient.setQueryData(["appointments", "detail", appointment.id], appointment);
      void queryClient.invalidateQueries({ queryKey: listKey });
      void queryClient.invalidateQueries({ queryKey: ["appointments"] });
      // Sem a autorização do paciente a consulta vai para "Acesso necessário" e o detalhe explica.
      if (appointment.status === "InProgress") navigate(`/app/consultas/${appointment.id}`);
    },
  });

  const items = list.data?.items ?? emptyItems;
  const selected = selectedId ? items.find((item) => item.appointmentId === selectedId) ?? null : null;

  function select(appointmentId: string | null) {
    start.reset();
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (appointmentId) next.set("atendimento", appointmentId);
      else next.delete("atendimento");
      return next;
    }, { replace: true });
  }

  if (patient.isLoading) {
    return <LoadingBlock label="Carregando o paciente…" />;
  }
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

  if (isClinicalAccessDenied(list.error)) {
    return (
      <div className={styles.content}>
        <PatientHeader patient={person} activeSection="consultations" />
        <ClinicalAccessNotice patientId={patientId} onRetry={() => void list.refetch()} />
      </div>
    );
  }

  const hasSelection = Boolean(selectedId);
  const startError =
    start.isError
      ? start.error instanceof Error && start.error.message
        ? start.error.message
        : "Não foi possível iniciar o atendimento."
      : start.data && start.data.status === "AccessRequired"
        ? "O atendimento não começou: o paciente precisa autorizar de novo o acesso aos dados."
        : null;

  return (
    <div className={styles.content}>
      <PatientHeader
        patient={person}
        activeSection="consultations"
        capabilities={clinicalSummary.data?.capabilities}
      />

      <div className={clsx(styles.workspace, hasSelection && styles.hasSelection)}>
        <div className={styles.listColumn}>
          <ConsultationListPanel
            items={items}
            filter={filter}
            selectedId={selectedId}
            isLoading={list.isLoading}
            error={list.error instanceof Error ? list.error : null}
            timeZone={timeZone}
            canSchedule={can(session, "ManageSchedule")}
            onFilterChange={setFilter}
            onSelect={select}
            onSchedule={() => navigate(`/app/agenda/nova?patientId=${patientId}`)}
            onRetry={() => void list.refetch()}
          />
        </div>

        <div className={styles.detailColumn}>
          {hasSelection ? (
            <Button className={styles.mobileBack} type="button" variant="ghost" onClick={() => select(null)}>
              <ArrowLeft size={16} aria-hidden="true" />
              Voltar aos atendimentos
            </Button>
          ) : null}

          {!hasSelection ? (
            <section className={styles.detailEmpty}>
              <ClipboardList size={28} aria-hidden="true" />
              <h2>Selecione um atendimento</h2>
              <p>Abra uma consulta da lista para ver os detalhes, iniciar o atendimento ou ler o registro.</p>
            </section>
          ) : list.isLoading ? (
            <section className={styles.detailFeedback}>
              <LoadingBlock label="Carregando o atendimento…" />
            </section>
          ) : !selected ? (
            <section className={styles.detailEmpty}>
              <ClipboardList size={28} aria-hidden="true" />
              <h2>Atendimento não encontrado</h2>
              <p>O link pode estar incompleto ou o atendimento é de outro paciente.</p>
            </section>
          ) : (
            <ConsultationDetailPanel
              key={selected.appointmentId}
              consultation={selected}
              patientName={person.name}
              timeZone={timeZone}
              starting={start.isPending}
              startError={startError}
              onStart={() => start.mutate(selected.appointmentId)}
              onOpen={() => navigate(`/app/consultas/${selected.appointmentId}`)}
              onAgenda={() =>
                navigate(
                  `/app/agenda?date=${formatInTimeZone(selected.startUtc, timeZone, "yyyy-MM-dd")}&doctorId=${selected.doctorUserId}`,
                )}
            />
          )}
        </div>
      </div>
    </div>
  );
}
