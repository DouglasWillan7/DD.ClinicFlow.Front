import { ChevronDown } from "lucide-react";
import type { HealthcarePlan } from "../../api/types";
import styles from "./NewAppointmentPage.module.css";

/**
 * Plano da consulta: "Particular" mais os convênios que o médico aceita nesta clínica.
 * Sem médico escolhido a lista fica desabilitada, porque os convênios dependem dele.
 */
export function HealthcarePlanPicker({
  plans,
  selectedId,
  disabled = false,
  onChange,
}: {
  plans: HealthcarePlan[];
  selectedId: string | null;
  disabled?: boolean;
  onChange(healthcarePlanId: string | null): void;
}) {
  return (
    <div className={styles.stackField}>
      <label className={styles.fieldLabel} htmlFor="healthcare-plan-select">
        Plano
      </label>
      <span className={styles.selectWrap}>
        <select
          id="healthcare-plan-select"
          className={styles.planSelect}
          value={selectedId ?? ""}
          disabled={disabled}
          onChange={(event) => onChange(event.currentTarget.value || null)}
        >
          <option value="">Particular</option>
          {plans.map((plan) => (
            <option key={plan.id} value={plan.id}>
              {plan.name}
            </option>
          ))}
        </select>
        <ChevronDown
          size={16}
          className={styles.selectChevron}
          aria-hidden="true"
        />
      </span>
    </div>
  );
}
