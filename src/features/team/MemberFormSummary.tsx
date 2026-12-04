import { ShieldCheck, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useFormState, useWatch, type Control } from "react-hook-form";
import { roleIcons, roleLabels } from "../../auth/roles";
import overview from "../../components/RecordOverview.module.css";
import { StatusBadge } from "../../components/StatusBadge";
import { getInitials } from "../appointments/appointmentLabels";
import type { ClinicMemberFormValue } from "./memberFormModel";
import {
  changedMemberFields,
  missingMemberFields,
  registrationSummary,
} from "./memberSummaryModel";
import styles from "./ClinicMemberForm.module.css";

const missing = "—";

/**
 * Cartão de resumo ao lado do formulário do integrante: quem está sendo cadastrado ou editado,
 * como vai aparecer, e o que falta preencher (cadastro) ou o que mudou e ainda não foi salvo
 * (edição). Lê o formulário ao vivo; não grava nada.
 */
export function MemberFormSummary({
  control,
  mode,
  fallbackName,
  avatar,
  scheduling,
}: {
  control: Control<ClinicMemberFormValue>;
  mode: "create" | "edit";
  /** Nome exibido enquanto o campo está vazio (cadastro) ou travado (edição). */
  fallbackName: string;
  /** Foto da pessoa, na edição; sem ela ficam as iniciais do nome digitado. */
  avatar?: ReactNode;
  /** Semana e convênios que seguem com o cadastro de um médico. */
  scheduling?: { week: Array<{ label: string; hours: string }>; plans?: string };
}) {
  const value = useWatch({ control }) as ClinicMemberFormValue;
  const { dirtyFields } = useFormState({ control });
  const name = value.name?.trim() || fallbackName;
  const isDoctor = value.role === "Doctor";
  const pendingItems =
    mode === "create" ? missingMemberFields(value, mode) : changedMemberFields(dirtyFields);

  return (
    <section className={styles.summary} aria-labelledby="member-summary-title">
      <h2 id="member-summary-title" className={styles.summaryEyebrow}>
        Resumo
      </h2>

      <div className={styles.summaryIdentity}>
        {avatar ?? (
          <span className={styles.summaryAvatar} aria-hidden="true">
            {getInitials(name)}
          </span>
        )}
        <div className={styles.summaryCopy}>
          <strong>{name}</strong>
          <div className={styles.summaryBadges}>
            <StatusBadge tone="neutral" icon={roleIcons[value.role]}>
              {roleLabels[value.role]}
            </StatusBadge>
            {value.isAdmin ? (
              <StatusBadge tone="info" icon={ShieldCheck}>
                Administração
              </StatusBadge>
            ) : null}
          </div>
        </div>
      </div>

      <dl className={overview.data}>
        {isDoctor ? (
          <>
            <div>
              <dt>Registro</dt>
              <dd>{registrationSummary(value) || missing}</dd>
            </div>
            <div>
              <dt>Especialidade</dt>
              <dd>{value.specialty?.trim() || missing}</dd>
            </div>
          </>
        ) : null}
        <div>
          <dt>E-mail</dt>
          <dd>{value.email?.trim() || missing}</dd>
        </div>
        <div>
          <dt>Telefone</dt>
          <dd>{value.phone?.trim() || missing}</dd>
        </div>
        {isDoctor && scheduling ? (
          <>
            {scheduling.week.length === 0 ? (
              <div>
                <dt>Semana</dt>
                <dd>Nenhum horário definido</dd>
              </div>
            ) : (
              scheduling.week.map((row) => (
                <div key={row.label}>
                  <dt>{row.label}</dt>
                  <dd>{row.hours}</dd>
                </div>
              ))
            )}
            {scheduling.plans ? (
              <div>
                <dt>Convênios</dt>
                <dd>{scheduling.plans}</dd>
              </div>
            ) : null}
          </>
        ) : null}
      </dl>

      <div className={styles.summaryPending}>
        <strong>{mode === "create" ? "Falta preencher" : "Alterações não salvas"}</strong>
        {pendingItems.length === 0 ? (
          <p>
            {mode === "create"
              ? "Os campos obrigatórios estão preenchidos."
              : "Nenhuma alteração neste vínculo."}
          </p>
        ) : (
          <ul aria-label={mode === "create" ? "Falta preencher" : "Alterações não salvas"}>
            {pendingItems.map((item) => (
              <li key={item}>
                <TriangleAlert size={15} aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
