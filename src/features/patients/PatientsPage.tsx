import { useQuery } from "@tanstack/react-query";
import { formatInTimeZone } from "date-fns-tz";
import {
  ChevronRight,
  CircleOff,
  Hourglass,
  LockKeyhole,
  Plus,
  Stethoscope,
  UserRoundPlus,
  UsersRound,
  Video,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { Clinic, PatientListItem } from "../../api/types";
import { useArrivalNotice } from "../../app/arrivalNotice";
import { useNavigate, useSearchParams } from "../../app/navigation";
import { useAuth } from "../../auth/AuthProvider";
import { can } from "../../auth/permissions";
import { Button } from "../../components/Button";
import { ContextBar } from "../../components/ContextBar";
import { EmptyState, ErrorBlock, SuccessNote } from "../../components/Feedback";
import { FilterChips } from "../../components/FilterChips";
import { ListSearch } from "../../components/ListSearch";
import list from "../../components/RecordList.module.css";
import { RowMark } from "../../components/RowMark";
import { StatusBadge, type StatusTone } from "../../components/StatusBadge";
import { getAge } from "./patientFormatters";
import {
  countBySituation,
  filterPatients,
  getSharingMark,
  sharingDescriptions,
  sharingLabels,
  situationFilters,
  situationLabels,
  type SharingMark,
  type SituationFilter,
} from "./patientsList";
import styles from "./PatientsPage.module.css";

// Estado sempre com rótulo, ícone e cor.
const situationBadge: Record<
  PatientListItem["situation"],
  { tone: StatusTone; icon: LucideIcon }
> = {
  EmAcompanhamento: { tone: "info", icon: Stethoscope },
  NovoPaciente: { tone: "success", icon: UserRoundPlus },
  Inativo: { tone: "neutral", icon: CircleOff },
};

// Âmbar é espera (o pedido foi feito e depende do paciente); sem pedido é neutro.
// Na linha aparece só o ícone: o texto fica no tooltip e no nome acessível da linha.
const sharingMark: Record<
  SharingMark,
  { tone: "warning" | "neutral"; icon: LucideIcon }
> = {
  AwaitingPatient: { tone: "warning", icon: Hourglass },
  NotShared: { tone: "neutral", icon: LockKeyhole },
};

function SharingIcon({ mark }: { mark: SharingMark }) {
  const { tone, icon } = sharingMark[mark];
  // O nome acessível da linha já traz o estado; o tooltip é só visual.
  return (
    <RowMark
      tone={tone}
      icon={icon}
      label={sharingLabels[mark]}
      detail={sharingDescriptions[mark]}
    />
  );
}

export function PatientsPage() {
  const { request, session } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Filtro desta lista, não a busca global da topbar (que navega para a ficha).
  // A URL continua sendo a fonte única do termo, então o link é compartilhável.
  const search = params.get("search") ?? "";
  const [filter, setFilter] = useState<SituationFilter>("todos");
  const canReadClinicalRecord = can(session, "ReadClinicalRecord");
  // "Cadastro atualizado.", deixado por Editar cadastro a quem volta para a lista ao salvar.
  const notice = useArrivalNotice();

  const clinic = useQuery({
    queryKey: ["clinic", "current"],
    queryFn: () => request<Clinic>("/clinics/current"),
  });
  const timeZone = clinic.data?.timeZoneId ?? "America/Sao_Paulo";

  const query = useQuery({
    queryKey: ["patients", "list"],
    queryFn: () =>
      request<PatientListItem[]>("/patients?includeInactive=true"),
  });

  const patients = useMemo(() => query.data ?? [], [query.data]);
  const counts = useMemo(() => countBySituation(patients), [patients]);
  const rows = useMemo(
    () => filterPatients(patients, filter, search),
    [patients, filter, search],
  );

  function updateSearch(value: string) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set("search", value);
        else next.delete("search");
        return next;
      },
      { replace: true },
    );
  }

  return (
    <div className={list.page}>
      <ListSearch
        label="Filtrar pacientes"
        placeholder="Filtrar por nome ou telefone…"
        value={search}
        onChange={updateSearch}
      />

      <ContextBar
        currentAs="h1"
        crumbs={[{ label: "Pacientes" }, { label: "Todos os pacientes" }]}
        counter={query.isSuccess ? `${rows.length} de ${patients.length}` : "…"}
        action={
          <Button
            type="button"
            shape="pill"
            onClick={() => navigate("/app/pacientes/novo")}
          >
            <Plus size={16} aria-hidden="true" />
            Novo paciente
          </Button>
        }
      >
        <FilterChips<SituationFilter>
          label="Filtrar por situação"
          value={filter}
          onChange={setFilter}
          options={situationFilters.map(({ value, label }) => ({
            value,
            label: value === "todos" ? label : `${label} · ${counts[value]}`,
          }))}
        />
      </ContextBar>

      {notice ? (
        <div className={list.notices}>
          <SuccessNote>{notice}</SuccessNote>
        </div>
      ) : null}

      <section className={list.card} aria-label="Lista de pacientes">
        <div className={`${list.columns} ${styles.grid}`} aria-hidden="true">
          <span>Paciente</span>
          <span>Idade</span>
          <span>Telefone</span>
          <span>Última</span>
          <span>Próxima</span>
          <span>Situação</span>
          <span />
        </div>

        {query.isLoading ? (
          <div role="status" aria-label="Carregando pacientes">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className={list.skeletonRow}>
                <span className={list.skeletonLine} />
              </div>
            ))}
          </div>
        ) : query.isError ? (
          <div className={list.errorWrap}>
            <ErrorBlock
              message="Não foi possível carregar os pacientes."
              retry={() => void query.refetch()}
            />
          </div>
        ) : rows.length > 0 ? (
          <ul className={list.rows}>
            {rows.map((patient) => {
              const age = getAge(patient.birthDate);
              const sharing = getSharingMark(patient);
              return (
                <li key={patient.id}>
                  <button
                    type="button"
                    className={`${list.row} ${styles.grid}`}
                    onClick={() =>
                      navigate(
                        `/app/pacientes/${patient.id}${canReadClinicalRecord ? "" : "/editar"}`,
                      )
                    }
                    aria-label={`${canReadClinicalRecord ? "Abrir detalhes" : "Editar dados"} de ${patient.name}${sharing ? `, ${sharingLabels[sharing].toLocaleLowerCase("pt-BR")}` : ""}`}
                  >
                    <span className={list.identity}>
                      <span className={list.name}>{patient.name}</span>
                      {sharing ? <SharingIcon mark={sharing} /> : null}
                    </span>
                    <span className={list.cell} data-label="Idade">
                      {age === null ? (
                        <span className={list.muted}>—</span>
                      ) : (
                        `${age} anos`
                      )}
                    </span>
                    <span className={list.cell} data-label="Telefone">
                      {patient.phone}
                    </span>
                    <span className={list.cell} data-label="Última">
                      {patient.lastAppointmentUtc ? (
                        formatInTimeZone(
                          patient.lastAppointmentUtc,
                          timeZone,
                          "dd/MM/yyyy",
                        )
                      ) : (
                        <span className={list.muted}>—</span>
                      )}
                    </span>
                    <span
                      className={`${list.cell} ${styles.next}`}
                      data-label="Próxima"
                    >
                      {patient.nextAppointmentUtc ? (
                        <>
                          {patient.nextAppointmentType ===
                          "Teleconsultation" ? (
                            <Video size={15} aria-label="Teleconsulta" />
                          ) : null}
                          {formatInTimeZone(
                            patient.nextAppointmentUtc,
                            timeZone,
                            "dd/MM · HH:mm",
                          )}
                        </>
                      ) : (
                        <span className={list.muted}>—</span>
                      )}
                    </span>
                    <span className={list.cell}>
                      <StatusBadge
                        tone={situationBadge[patient.situation].tone}
                        icon={situationBadge[patient.situation].icon}
                      >
                        {situationLabels[patient.situation]}
                      </StatusBadge>
                    </span>
                    <ChevronRight
                      className={list.chevron}
                      size={14}
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={list.empty}>
            <EmptyState
              icon={UsersRound}
              title={
                patients.length === 0
                  ? "A lista de pacientes começa aqui"
                  : search.trim()
                    ? "Nenhum resultado"
                    : "Nenhum paciente nesta situação"
              }
              description={
                patients.length === 0
                  ? "Cadastre a primeira pessoa atendida."
                  : search.trim()
                    ? `Nenhum paciente encontrado para “${search.trim()}”.`
                    : "Escolha outro filtro ou cadastre um novo paciente."
              }
              action={
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => navigate("/app/pacientes/novo")}
                >
                  + Cadastrar novo paciente
                </Button>
              }
            />
          </div>
        )}
      </section>
    </div>
  );
}
