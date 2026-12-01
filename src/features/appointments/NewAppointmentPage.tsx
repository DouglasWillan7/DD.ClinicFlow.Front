import {
  type QueryKey,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { addDays, endOfMonth, format, startOfMonth } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { Check, MapPin, Video } from "lucide-react";
import {
  useEffect,
  useCallback,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { ApiError } from "../../api/client";
import { parseGuid } from "../../api/identifiers";
import type {
  Appointment,
  AppointmentType,
  Clinic,
  DoctorAvailability,
  HealthcarePlan,
  Member,
  PatientDemographic,
  UserClinicHealthcarePlans,
} from "../../api/types";
import { useNavigate, useSearchParams } from "../../app/navigation";
import { useAuth } from "../../auth/AuthProvider";
import { can, isLimitedToOwnSchedule } from "../../auth/permissions";
import { listReachableDoctors } from "./agendaDoctors";
import { getAuthScope } from "../../auth/sessionScope";
import { ContextBar } from "../../components/ContextBar";
import { ErrorBlock, LoadingBlock } from "../../components/Feedback";
import { AppointmentCalendar } from "./AppointmentCalendar";
import { AppointmentSummary } from "./AppointmentSummary";
import {
  appointmentTypeLabels,
  formatDateOnlyWeekday,
  parseDateOnly,
} from "./appointmentLabels";
import { DoctorPicker } from "./DoctorPicker";
import { HealthcarePlanPicker } from "./HealthcarePlanPicker";
import {
  clearDraft,
  emptyNewAppointmentSelection,
  restoreDraft,
  saveDraft,
  selectionReducer,
  type NewAppointmentSelectionAction,
  type NewAppointmentSelection,
} from "./newAppointmentState";
import { PatientPicker } from "./PatientPicker";
import { PatientSearchDialog } from "./PatientSearchDialog";
import { TimeSlotPicker } from "./TimeSlotPicker";
import styles from "./NewAppointmentPage.module.css";

const appointmentTypes: Array<{
  value: AppointmentType;
  icon: typeof MapPin;
}> = [
  { value: "InPerson", icon: MapPin },
  { value: "Teleconsultation", icon: Video },
];

type BookingAttempt = Readonly<{
  payload: Readonly<{
    patientId: string;
    doctorUserId: string;
    startUtc: string;
    type: AppointmentType;
    notes: null;
    healthcarePlanId?: string;
  }>;
  date: string;
  availabilityKey: QueryKey;
  availabilityPath: string;
  selectionRevision: number;
}>;

function selectionMatchesAttempt(
  selection: NewAppointmentSelection,
  attempt: BookingAttempt,
) {
  return (
    selection.patient?.id === attempt.payload.patientId &&
    selection.doctor?.userId === attempt.payload.doctorUserId &&
    selection.type === attempt.payload.type &&
    selection.date === attempt.date &&
    selection.slot?.startUtc === attempt.payload.startUtc
    && (selection.healthcarePlanId ?? null) ===
      (attempt.payload.healthcarePlanId ?? null)
  );
}

function safeDate(value: string | null) {
  return value && parseDateOnly(value) ? value : null;
}

function safeTime(value: string | null) {
  return value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
}

function getErrorMessage(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Não foi possível criar a consulta. Tente novamente.";
}

function findEarliestSlot(availability: DoctorAvailability | undefined) {
  if (!availability) return null;

  return (
    availability.days
      .flatMap((day) =>
        day.slots.map((slot) => ({ date: day.date, slot })),
      )
      .sort(
        (first, second) =>
          Date.parse(first.slot.startUtc) - Date.parse(second.slot.startUtc),
      )[0] ?? null
  );
}

export function NewAppointmentPage() {
  const { request, session } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const authScope = session ? getAuthScope(session) : "";
  const ownScheduleOnly = isLimitedToOwnSchedule(session);
  const quickMode = params.get("mode") === "quick";
  const openedFromHome =
    params.get("origin") === "home" && can(session, "ReadClinicalRecord");
  const [restoredDraft] = useState(() =>
    authScope ? restoreDraft(authScope) : null,
  );
  const patientIdFromUrl = parseGuid(params.get("patientId"));
  const requestedPatientId =
    patientIdFromUrl ?? parseGuid(restoredDraft?.patientId);
  const contextDate = safeDate(params.get("date"));
  // Slot livre clicado na agenda: dia, médico e horário já resolvidos.
  const doctorIdFromUrl = parseGuid(params.get("doctorId"));
  const contextTime = safeTime(params.get("time"));
  const initialMonthDate =
    contextDate ?? safeDate(restoredDraft?.date ?? null);
  const [month, setMonth] = useState(() =>
    startOfMonth(initialMonthDate ? parseDateOnly(initialMonthDate)! : new Date()),
  );
  const [selection, dispatch] = useReducer(selectionReducer, {
    ...emptyNewAppointmentSelection,
    type: restoredDraft?.type ?? (quickMode ? "InPerson" : null),
    healthcarePlanId: restoredDraft?.healthcarePlanId ?? null,
  });
  const selectionRevision = useRef(0);
  const latestSelection = useRef(selection);
  const [doctorSearch, setDoctorSearch] = useState("");
  const [patientDialogOpen, setPatientDialogOpen] = useState(false);
  const [confirmError, setConfirmError] = useReducer(
    (_current: string | null, next: string | null) => next,
    null,
  );
  const [quickRefreshPending, setQuickRefreshPending] = useState(false);
  const patientParamGeneration = useRef(requestedPatientId);
  const pendingPatientHydration = useRef(requestedPatientId);
  const restoredDoctor = useRef(false);
  const restoredDate = useRef(false);

  const dispatchSelection = useCallback(
    (action: NewAppointmentSelectionAction) => {
      selectionRevision.current += 1;
      dispatch(action);
    },
    [],
  );

  useLayoutEffect(() => {
    latestSelection.current = selection;
  }, [selection]);

  useLayoutEffect(() => {
    if (patientParamGeneration.current === requestedPatientId) return;
    patientParamGeneration.current = requestedPatientId;
    pendingPatientHydration.current = requestedPatientId;
  }, [requestedPatientId]);

  const clinic = useQuery({
    queryKey: ["new-appointment", authScope, "clinic"],
    queryFn: () => request<Clinic>("/clinics/current"),
    enabled: Boolean(authScope),
  });
  const members = useQuery({
    queryKey: ["new-appointment", authScope, "members"],
    queryFn: () => request<Member[]>(
      `/clinics/${session?.clinicId}/members/summary`,
    ),
    enabled: Boolean(authScope),
  });
  const healthcarePlans = useQuery({
    queryKey: ["new-appointment", authScope, "healthcare-plans"],
    queryFn: () => request<HealthcarePlan[]>("/healthcare-plans"),
    enabled: Boolean(authScope && selection.doctor),
  });
  const acceptedPlanIds = useQuery({
    queryKey: [
      "new-appointment",
      authScope,
      "doctor-healthcare-plans",
      selection.doctor?.userClinicId,
    ],
    queryFn: () => request<UserClinicHealthcarePlans>(
      `/clinics/${session?.clinicId}/members/${selection.doctor?.userClinicId}/healthcare-plans`,
    ),
    enabled: Boolean(authScope && session?.clinicId && selection.doctor),
  });
  const patient = useQuery({
    queryKey: ["new-appointment", authScope, "patient", requestedPatientId],
    queryFn: () =>
      request<PatientDemographic>(
        `/patients/${encodeURIComponent(requestedPatientId!)}`,
      ),
    enabled: Boolean(authScope && requestedPatientId),
  });

  useEffect(() => {
    if (
      !patient.data ||
      pendingPatientHydration.current !== requestedPatientId
    ) {
      return;
    }
    pendingPatientHydration.current = null;
    dispatchSelection({ type: "patient", patient: patient.data });
  }, [dispatchSelection, patient.data, requestedPatientId]);

  useEffect(() => {
    if (restoredDoctor.current || !members.data) return;
    restoredDoctor.current = true;
    const reachable = listReachableDoctors(members.data, session);
    const doctorId = doctorIdFromUrl ?? restoredDraft?.doctorId;
    // O médico agenda só na própria agenda: ela já vem escolhida, venha ele da
    // agenda, do Início ou do detalhe do paciente.
    const doctor = ownScheduleOnly
      ? reachable[0]
      : reachable.find((member) => member.userId === doctorId);
    if (!doctor) return;
    dispatchSelection({ type: "doctor", doctor });
  }, [
    dispatchSelection,
    doctorIdFromUrl,
    members.data,
    ownScheduleOnly,
    restoredDraft,
    session,
  ]);

  const monthFrom = format(startOfMonth(month), "yyyy-MM-dd");
  const monthTo = format(endOfMonth(month), "yyyy-MM-dd");
  const clinicToday = clinic.data
    ? formatInTimeZone(new Date(), clinic.data.timeZoneId, "yyyy-MM-dd")
    : null;
  const quickTo = clinicToday
    ? format(addDays(parseDateOnly(clinicToday)!, 61), "yyyy-MM-dd")
    : null;
  const availabilityFrom = quickMode ? clinicToday : monthFrom;
  const availabilityTo = quickMode ? quickTo : monthTo;
  const availabilityKey: QueryKey = [
    "new-appointment",
    authScope,
    "availability",
    selection.doctor?.userId,
    availabilityFrom,
    availabilityTo,
  ];
  const availabilityPath = selection.doctor && availabilityFrom && availabilityTo
    ? `/doctors/${encodeURIComponent(selection.doctor.userId)}/availability?from=${availabilityFrom}&to=${availabilityTo}`
    : null;
  const availability = useQuery({
    queryKey: availabilityKey,
    queryFn: () =>
      request<DoctorAvailability>(availabilityPath!),
    enabled: Boolean(authScope && availabilityPath),
  });

  useEffect(() => {
    if (quickMode || restoredDate.current || !availability.data) return;
    restoredDate.current = true;
    // O dia só vem pronto da URL quando a agenda mandou um horário específico.
    const wantedDate = contextTime ? contextDate : restoredDraft?.date;
    const day = availability.data.days.find(
      (candidate) => candidate.date === wantedDate,
    );
    if (day?.status !== "Available" || day.slots.length === 0) return;
    dispatchSelection({ type: "date", date: day.date });
    const slot = contextTime
      ? day.slots.find((candidate) => candidate.label === contextTime)
      : null;
    if (slot) dispatchSelection({ type: "slot", slot });
  }, [
    availability.data,
    contextDate,
    contextTime,
    dispatchSelection,
    quickMode,
    restoredDraft,
  ]);

  useEffect(() => {
    if (quickMode || !selection.slot || !availability.data) return;
    const stillAvailable = availability.data.days.some((day) =>
      day.slots.some((slot) => slot.startUtc === selection.slot?.startUtc),
    );
    if (!stillAvailable) {
      dispatchSelection({ type: "slot", slot: null });
      setConfirmError(
        "O horário selecionado não está mais disponível. Escolha outro.",
      );
    }
  }, [availability.data, dispatchSelection, quickMode, selection.slot]);

  const quickSlot = useMemo(
    () => (quickMode ? findEarliestSlot(availability.data) : null),
    [availability.data, quickMode],
  );

  useEffect(() => {
    if (
      !quickMode ||
      !availability.data ||
      availability.isError ||
      quickRefreshPending
    ) {
      return;
    }

    if (!quickSlot) {
      if (selection.date || selection.slot) {
        dispatchSelection({ type: "date", date: null });
      }
      return;
    }

    if (
      selection.date === quickSlot.date &&
      selection.slot?.startUtc === quickSlot.slot.startUtc
    ) {
      return;
    }

    dispatchSelection({ type: "date", date: quickSlot.date });
    dispatchSelection({ type: "slot", slot: quickSlot.slot });
  }, [
    availability.data,
    availability.isError,
    dispatchSelection,
    quickMode,
    quickRefreshPending,
    quickSlot,
    selection.date,
    selection.slot,
  ]);

  const selectedDay = useMemo(
    () =>
      availability.data?.days.find((day) => day.date === selection.date) ??
      null,
    [availability.data, selection.date],
  );
  const acceptedHealthcarePlans = useMemo(() => {
    const acceptedIds = new Set(
      acceptedPlanIds.data?.healthcarePlanIds ?? [],
    );
    return (healthcarePlans.data ?? []).filter((plan) =>
      acceptedIds.has(plan.id),
    );
  }, [acceptedPlanIds.data, healthcarePlans.data]);

  useEffect(() => {
    if (!selection.healthcarePlanId || healthcarePlans.isPending || acceptedPlanIds.isPending) {
      return;
    }
    if (
      !acceptedHealthcarePlans.some(
        (plan) => plan.id === selection.healthcarePlanId,
      )
    ) {
      dispatchSelection({ type: "healthcarePlan", healthcarePlanId: null });
    }
  }, [
    acceptedHealthcarePlans,
    dispatchSelection,
    acceptedPlanIds.isPending,
    healthcarePlans.isPending,
    selection.healthcarePlanId,
  ]);

  const mutation = useMutation({
    mutationFn: (attempt: BookingAttempt) =>
      request<Appointment>("/appointments", {
        method: "POST",
        body: JSON.stringify(attempt.payload),
      }),
    onSuccess: (appointment, attempt) => {
      clearDraft(authScope);
      setConfirmError(null);
      queryClient.setQueryData(
        ["appointments", "detail", appointment.id],
        appointment,
      );
      void queryClient.invalidateQueries({ queryKey: ["appointments"] });
      void queryClient.invalidateQueries({
        queryKey: attempt.availabilityKey,
        exact: true,
      });
      const destination = openedFromHome
        ? `/app/inicio?date=${attempt.date}&appointmentId=${encodeURIComponent(appointment.id)}&created=true`
        : `/app/agenda?date=${attempt.date}&doctorId=${encodeURIComponent(appointment.doctorUserId)}&appointmentId=${encodeURIComponent(appointment.id)}&created=true`;
      navigate(destination);
    },
    onError: (error, attempt) => {
      const attemptIsStillActive = selectionMatchesAttempt(
        latestSelection.current,
        attempt,
      ) && selectionRevision.current === attempt.selectionRevision;
      if (attemptIsStillActive) setConfirmError(getErrorMessage(error));
      if (error instanceof ApiError && error.status === 409) {
        if (attemptIsStillActive) {
          dispatchSelection({ type: "slot", slot: null });
          if (quickMode) setQuickRefreshPending(true);
        }
        void queryClient
          .invalidateQueries({
            queryKey: attempt.availabilityKey,
            exact: true,
            refetchType: "none",
          })
          .then(() =>
            queryClient.fetchQuery({
              queryKey: attempt.availabilityKey,
              queryFn: () =>
                request<DoctorAvailability>(attempt.availabilityPath),
              staleTime: 0,
            }),
          )
          .catch(() => undefined)
          .finally(() => {
            if (attemptIsStillActive && quickMode) {
              setQuickRefreshPending(false);
            }
          });
      }
    },
  });

  function returnToAgenda() {
    clearDraft(authScope);
    const date = contextDate ?? selection.date;
    const destination = openedFromHome ? "/app/inicio" : "/app/agenda";
    navigate(date ? `${destination}?date=${date}` : destination);
  }

  function createPatient() {
    saveDraft(selection, authScope);
    setPatientDialogOpen(false);
    const returnParams = new URLSearchParams();
    const returnDate = selection.date ?? contextDate;
    if (returnDate) returnParams.set("date", returnDate);
    if (quickMode) returnParams.set("mode", "quick");
    if (openedFromHome) returnParams.set("origin", "home");
    const returnQuery = returnParams.toString();
    const returnTo = `/app/agenda/nova${returnQuery ? `?${returnQuery}` : ""}`;
    navigate(
      `/app/pacientes/novo?${new URLSearchParams({ returnTo }).toString()}`,
    );
  }

  function changeMonth(nextMonth: Date) {
    const next = startOfMonth(nextMonth);
    setMonth(next);
    setConfirmError(null);
    if (
      selection.date &&
      selection.date.slice(0, 7) !== format(next, "yyyy-MM")
    ) {
      dispatchSelection({ type: "date", date: null });
    }
  }

  const loadingResources = clinic.isPending || members.isPending;
  const resourceError = clinic.isError || members.isError;

  return (
    <div className={styles.bookingPage}>
      {/* O voltar limpa o rascunho e devolve à data de origem, por isso é botão. */}
      <ContextBar
        currentAs="h1"
        back={{
          label: openedFromHome ? "Voltar para o início" : "Voltar para a agenda",
          onClick: returnToAgenda,
        }}
        crumbs={[
          { label: openedFromHome ? "Início" : "Agendas" },
          { label: quickMode ? "Consulta rápida" : "Nova consulta" },
        ]}
      />

      {loadingResources ? (
        <LoadingBlock label="Preparando pacientes e médicos…" />
      ) : resourceError || !clinic.data || !members.data ? (
        <ErrorBlock
          message="Não foi possível preparar o novo agendamento."
          retry={() => {
            void clinic.refetch();
            void members.refetch();
          }}
        />
      ) : (
        <>
          <div className={styles.bookingColumns}>
            <div className={styles.bookingColumn}>
              <PatientPicker
                patient={selection.patient}
                onOpen={() => setPatientDialogOpen(true)}
              />

              {patient.isError ? (
                <ErrorBlock
                  message="Não foi possível carregar o paciente informado."
                  retry={() => void patient.refetch()}
                />
              ) : null}

              <DoctorPicker
                members={listReachableDoctors(members.data, session)}
                searchable={!ownScheduleOnly}
                doctorId={selection.doctor?.userId ?? null}
                search={doctorSearch}
                onSearchChange={setDoctorSearch}
                onDoctorChange={(doctor) => {
                  setConfirmError(null);
                  setQuickRefreshPending(false);
                  dispatchSelection({ type: "doctor", doctor });
                }}
              />

              <section
                className={styles.card}
                aria-labelledby="appointment-care-title"
              >
                <h2 id="appointment-care-title" className={styles.cardTitle}>
                  Atendimento
                </h2>
                <div className={styles.careWrap}>
                  <div className={styles.careGrid}>
                    <div className={styles.stackField}>
                      <span id="appointment-type-label" className={styles.fieldLabel}>
                        Tipo
                      </span>
                      <div
                        className={styles.segmented}
                        role="group"
                        aria-labelledby="appointment-type-label"
                      >
                        {appointmentTypes.map((option) => {
                          const selected = selection.type === option.value;
                          const Icon = selected ? Check : option.icon;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              className={styles.segment}
                              aria-label={appointmentTypeLabels[option.value]}
                              aria-pressed={selected}
                              onClick={() => {
                                setConfirmError(null);
                                dispatchSelection({
                                  type: "appointmentType",
                                  appointmentType: option.value,
                                });
                              }}
                            >
                              <span className={styles.segmentFace}>
                                <Icon size={15} aria-hidden="true" />
                                <span>{appointmentTypeLabels[option.value]}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <HealthcarePlanPicker
                      plans={acceptedHealthcarePlans}
                      selectedId={selection.healthcarePlanId ?? null}
                      disabled={!selection.doctor}
                      onChange={(healthcarePlanId) => {
                        setConfirmError(null);
                        dispatchSelection({ type: "healthcarePlan", healthcarePlanId });
                      }}
                    />
                  </div>
                </div>
              </section>
            </div>

            <div className={styles.bookingColumn}>
              {quickMode ? (
                !selection.doctor ? (
                  <section
                    className={styles.card}
                    aria-labelledby="quick-slot-title"
                  >
                    <h2 id="quick-slot-title" className={styles.cardTitle}>
                      Próximo horário livre
                    </h2>
                    <p className={styles.emptyMessage} role="status">
                      Selecione um médico para buscar o próximo horário livre.
                    </p>
                  </section>
                ) : availability.isPending || quickRefreshPending ? (
                  <section className={styles.card} aria-label="Próximo horário livre">
                    <LoadingBlock label="Buscando o próximo horário livre…" />
                  </section>
                ) : availability.isError || !availability.data ? (
                  <section className={styles.card} aria-label="Próximo horário livre">
                    <ErrorBlock
                      message="Não foi possível buscar o próximo horário livre."
                      retry={() => void availability.refetch()}
                    />
                  </section>
                ) : (
                  <section
                    className={styles.card}
                    aria-labelledby="quick-slot-title"
                  >
                    <h2 id="quick-slot-title" className={styles.cardTitle}>
                      Próximo horário livre
                    </h2>
                    <p className={styles.emptyMessage} role="status">
                      {quickSlot
                        ? "O primeiro horário disponível já foi selecionado para você."
                        : "Nenhum horário livre nos próximos 62 dias."}
                    </p>
                  </section>
                )
              ) : (
                <section className={styles.card} aria-labelledby="when-title">
                  <h2 id="when-title" className={styles.cardTitle}>
                    Data e horário
                  </h2>
                  {!selection.doctor ? (
                    <p className={styles.emptyMessage} role="status">
                      Selecione um médico para carregar a disponibilidade real.
                    </p>
                  ) : availability.isPending ? (
                    <LoadingBlock label="Carregando disponibilidade…" />
                  ) : availability.isError || !availability.data ? (
                    <ErrorBlock
                      message="Não foi possível carregar a disponibilidade do médico."
                      retry={() => void availability.refetch()}
                    />
                  ) : (
                    <div className={styles.whenWrap}>
                      <div className={styles.when}>
                        <AppointmentCalendar
                          month={month}
                          days={availability.data.days}
                          timeZoneId={availability.data.timeZoneId}
                          selectedDate={selection.date}
                          onMonthChange={changeMonth}
                          onDateChange={(date) => {
                            setConfirmError(null);
                            dispatchSelection({ type: "date", date });
                          }}
                        />
                        <TimeSlotPicker
                          slots={selectedDay?.slots ?? []}
                          selectedStartUtc={selection.slot?.startUtc ?? null}
                          disabled={!selection.date}
                          dateLabel={formatDateOnlyWeekday(selection.date)}
                          onChange={(slot) => {
                            setConfirmError(null);
                            dispatchSelection({ type: "slot", slot });
                          }}
                        />
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>

          <AppointmentSummary
            selection={selection}
            healthcarePlans={acceptedHealthcarePlans}
            automaticSlot={quickMode}
            pending={mutation.isPending}
            error={confirmError}
            onConfirm={() => {
              if (
                !selection.patient ||
                !selection.doctor ||
                !selection.type ||
                !selection.date ||
                !selection.slot
              ) {
                return;
              }
              mutation.mutate({
                payload: {
                  patientId: selection.patient.id,
                  doctorUserId: selection.doctor.userId,
                  startUtc: selection.slot.startUtc,
                  type: selection.type,
                  notes: null,
                  ...(selection.healthcarePlanId
                    ? { healthcarePlanId: selection.healthcarePlanId }
                    : {}),
                },
                date: selection.date,
                availabilityKey: [...availabilityKey],
                availabilityPath: availabilityPath!,
                selectionRevision: selectionRevision.current,
              });
            }}
          />
        </>
      )}

      <PatientSearchDialog
        open={patientDialogOpen}
        selectedId={selection.patient?.id ?? null}
        onSelect={(nextPatient) => {
          pendingPatientHydration.current = null;
          dispatchSelection({ type: "patient", patient: nextPatient });
        }}
        onClose={() => setPatientDialogOpen(false)}
        onCreate={createPatient}
      />
    </div>
  );
}
