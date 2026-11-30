import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { formatInTimeZone } from "date-fns-tz";
import { ArrowLeft, ClipboardList } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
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
import {
  type ConsultationFilter,
  consultationKeys,
  pickDefaultConsultation,
} from "./consultations/consultationQueries";
import { usePatientClinicalSummary } from "./exams/clinicalReportQueries";
import { isClinicalAccessDenied } from "./patientClinicalAccess";
import { PatientHeader } from "./PatientHeader";
import styles from "./PatientConsultationsPage.module.css";

const emptyItems: PatientConsultation[] = [];

/** O mesmo corte do CSS: a partir de 960px lista e detalhe ficam lado a lado. */
const sideBySideQuery = "(min-width: 960px)";

function subscribeToLayout(onChange: () => void) {
  const media = window.matchMedia?.(sideBySideQuery);
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}

function isSideBySide() {
  return window.matchMedia?.(sideBySideQuery).matches ?? true;
}

/**
 * Aba Atendimentos do prontuário: as consultas do paciente com o médico logado, em qualquer
 * estado, e os atendimentos já realizados por colegas da clínica. É daqui que o médico inicia o
 * atendimento de uma consulta confirmada. Com lista e detalhe lado a lado, a aba já abre no
 * atendimento mais relevante; no celular ela abre na lista, que é a tela inteira.
 */
export function PatientConsultationsPage({ patientId }: { patientId: string }) {
  const { request, session } = useAuth();
  const timeZone = useClinicTimeZone();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<ConsultationFilter>("all");
  const linkedId = params.get("atendimento");
  const sideBySide = useSyncExternalStore(subscribeToLayout, isSideBySide, () => true);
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
  // A escolha automática não vai para a URL: o link continua dizendo só o que a pessoa escolheu.
  const selectedId = linkedId ?? (sideBySide ? pickDefaultConsultation(items, timeZone) : null);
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
  // Paciente sem atendimento (ou lista que falhou): não sobra coluna de detalhe vazia ao lado.
  const listOnly = !hasSelection && !list.isLoading;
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

      <div className={clsx(styles.workspace, hasSelection && styles.hasSelection, listOnly && styles.listOnly)}>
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
          {linkedId ? (
            <Button className={styles.mobileBack} type="button" variant="ghost" onClick={() => select(null)}>
              <ArrowLeft size={16} aria-hidden="true" />
              Voltar aos atendimentos
            </Button>
          ) : null}

          {list.isLoading ? (
            <section className={styles.detailFeedback}>
              <LoadingBlock label="Carregando o atendimento…" />
            </section>
          ) : !selected ? (
            // Sem link e sem atendimento para abrir, a lista já explica o vazio ou o erro.
            linkedId ? (
              <section className={styles.detailEmpty}>
                <ClipboardList size={28} aria-hidden="true" />
                <h2>Atendimento não encontrado</h2>
                <p>O link pode estar incompleto ou o atendimento é de outro paciente.</p>
              </section>
            ) : null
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
