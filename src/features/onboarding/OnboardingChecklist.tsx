import clsx from "clsx";
import { ArrowRight, Check, Circle, LockKeyhole, Route } from "lucide-react";
import type { OnboardingStatus } from "../../api/types";
import { Link } from "../../app/navigation";
import { getOnboardingProgress, getOnboardingStepPath } from "./onboarding";
import styles from "./OnboardingChecklist.module.css";

export function OnboardingChecklist({ status }: { status: OnboardingStatus }) {
  const progress = getOnboardingProgress(status);

  return (
    <section className={styles.checklist} aria-labelledby="onboarding-title">
      <header>
        <span className={styles.routeIcon} aria-hidden="true">
          <Route size={18} />
        </span>
        <div>
          <h2 id="onboarding-title">
            {status.completed ? "Clínica pronta para operar" : "Primeiros passos"}
          </h2>
          <p>
            {status.completedCount} de {status.totalCount} etapas concluídas
          </p>
        </div>
        <strong className={styles.percentage}>{progress}%</strong>
      </header>

      <div
        className={styles.progress}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        aria-label="Progresso da configuração"
      >
        <span style={{ width: `${progress}%` }} />
      </div>

      <ol>
        {status.steps.map((step) => (
          <li
            key={step.code}
            className={clsx(
              step.completed && styles.done,
              step.blocked && !step.completed && styles.blocked,
            )}
          >
            <span className={styles.marker} aria-hidden="true">
              {step.completed ? <Check size={15} /> : <Circle size={15} />}
            </span>
            {step.blocked && !step.completed ? (
              <span className={styles.blockedLabel}>
                {step.label}
                <small>Conclua a etapa necessária primeiro</small>
              </span>
            ) : (
              <Link to={getOnboardingStepPath(step)}>{step.label}</Link>
            )}
            {step.blocked && !step.completed ? (
              <LockKeyhole size={14} aria-label="Etapa bloqueada" />
            ) : !step.completed ? (
              <ArrowRight size={15} aria-hidden="true" />
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
