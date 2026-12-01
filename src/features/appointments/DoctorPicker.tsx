import { Check, ChevronDown, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Member } from "../../api/types";
import { filterDoctors, getInitials } from "./appointmentLabels";
import styles from "./NewAppointmentPage.module.css";

export interface DoctorPickerProps {
  members: Member[];
  doctorId: string | null;
  search: string;
  /** Sem o que escolher (médico na própria agenda), a lista suspensa some. */
  searchable?: boolean;
  onDoctorChange(doctor: Member): void;
  onSearchChange(search: string): void;
}

function DoctorIdentity({ doctor }: { doctor: Member }) {
  const name = doctor.displayName.trim();
  return (
    <>
      <span className={styles.doctorAvatar} aria-hidden="true">
        {getInitials(name)}
      </span>
      <span className={styles.doctorIdentity}>
        <span className={styles.doctorName}>{name}</span>{" "}
        <span className={styles.doctorSpecialty}>
          {doctor.specialty?.trim() || "Sem especialidade"}
        </span>
      </span>
    </>
  );
}

/**
 * Médico da consulta numa lista suspensa: fechada, mostra só o escolhido; aberta,
 * traz a busca (nome e especialidade) e os médicos. Agendar não passa por filtro
 * de especialidade.
 */
export function DoctorPicker({
  members,
  doctorId,
  search,
  searchable = true,
  onDoctorChange,
  onSearchChange,
}: DoctorPickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const selected = members.find((member) => member.userId === doctorId) ?? null;
  const doctors = filterDoctors(members, search);

  // Fechar descarta a busca: a próxima abertura mostra todos os médicos de novo.
  const close = useCallback(
    (restoreFocus: boolean) => {
      setOpen(false);
      onSearchChange("");
      if (restoreFocus) triggerRef.current?.focus();
    },
    [onSearchChange],
  );

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();

    function closeOnOutside(event: PointerEvent) {
      if (rootRef.current?.contains(event.target as Node)) return;
      close(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      close(true);
    }

    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [close, open]);

  return (
    <section
      className={styles.card}
      role="group"
      aria-labelledby="doctor-picker-title"
    >
      <h2 id="doctor-picker-title" className={styles.cardTitle}>
        Médico
      </h2>

      {searchable ? (
        <div
          ref={rootRef}
          className={styles.combo}
          onBlur={(event) => {
            // Sair da lista pelo teclado também a fecha.
            if (!open || event.currentTarget.contains(event.relatedTarget)) return;
            close(false);
          }}
        >
          <button
            ref={triggerRef}
            type="button"
            className={styles.comboTrigger}
            aria-haspopup="true"
            aria-expanded={open}
            aria-controls={open ? "doctor-picker-options" : undefined}
            aria-labelledby="doctor-picker-title doctor-picker-value"
            onClick={() => (open ? close(false) : setOpen(true))}
          >
            <span id="doctor-picker-value" className={styles.comboValue}>
              {selected ? (
                <DoctorIdentity doctor={selected} />
              ) : (
                <span className={styles.comboPlaceholder}>Selecionar médico</span>
              )}
            </span>
            <ChevronDown
              size={16}
              className={styles.comboChevron}
              aria-hidden="true"
            />
          </button>

          {open ? (
            <div id="doctor-picker-options" className={styles.comboPopover}>
              <label className={`${styles.searchPill} ${styles.doctorSearch}`}>
                <span className="srOnly">Buscar médico</span>
                <Search size={18} aria-hidden="true" />
                <input
                  ref={searchRef}
                  type="search"
                  value={search}
                  placeholder="Buscar médico ou especialidade…"
                  onChange={(event) => onSearchChange(event.currentTarget.value)}
                />
              </label>

              {doctors.length ? (
                <div
                  className={styles.doctorList}
                  role="group"
                  aria-label="Médicos disponíveis"
                >
                  {doctors.map((doctor) => {
                    const isSelected = doctor.userId === doctorId;
                    const name = doctor.displayName.trim();
                    return (
                      <button
                        key={doctor.userId}
                        type="button"
                        className={styles.doctorRow}
                        aria-label={isSelected ? `${name}, selecionada` : name}
                        aria-pressed={isSelected}
                        onClick={() => {
                          onDoctorChange(doctor);
                          close(true);
                        }}
                      >
                        <DoctorIdentity doctor={doctor} />
                        {isSelected ? (
                          <>
                            <Check
                              size={16}
                              className={styles.rowCheck}
                              aria-hidden="true"
                            />
                            <span className="srOnly">Selecionada</span>
                          </>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className={styles.emptyMessage} role="status">
                  Nenhum médico encontrado para estes filtros.
                </p>
              )}
            </div>
          ) : null}
        </div>
      ) : selected ? (
        <div className={styles.doctorStatic}>
          <DoctorIdentity doctor={selected} />
        </div>
      ) : null}
    </section>
  );
}
