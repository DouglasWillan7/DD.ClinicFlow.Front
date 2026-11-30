import clsx from "clsx";
import {
  Bookmark,
  ClipboardCheck,
  FlaskConical,
  Footprints,
  Pill,
  Signpost,
  Thermometer,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import {
  type ConsultationImportantPoint,
  type ConsultationPointCategory,
  getConsultationPointCategoryLabel,
} from "../../transcription/importantPoints";
import { groupConsultationPoints } from "./consultationPoints";
import styles from "./ConsultationPointsList.module.css";

const categoryIcons: Record<ConsultationPointCategory, LucideIcon> = {
  Symptom: Thermometer,
  Alert: TriangleAlert,
  Medication: Pill,
  Habit: Footprints,
  Conduct: ClipboardCheck,
  Exam: FlaskConical,
  Guidance: Signpost,
};

/**
 * Pontos importantes salvos de um atendimento, agrupados por tema. O tema (sintoma, medicação,
 * conduta...) é o que a pessoa procura ao bater o olho, então aparece uma vez só, em destaque e
 * com ícone, e os pontos dele vêm embaixo. "Alerta" usa o âmbar de atenção para não se perder.
 */
export function ConsultationPointsList({
  points,
  className,
}: {
  points: ConsultationImportantPoint[];
  className?: string;
}) {
  return (
    <ul className={clsx(styles.groups, className)}>
      {groupConsultationPoints(points).map((group) => {
        // Categoria que a web ainda não conhece cai no ícone neutro, com o rótulo de reserva.
        const Icon = categoryIcons[group.category as ConsultationPointCategory] ?? Bookmark;
        const label = getConsultationPointCategoryLabel(group.category);
        return (
          <li key={group.category} className={clsx(styles.group, group.category === "Alert" && styles.alert)}>
            <span className={styles.icon} aria-hidden="true">
              <Icon size={17} />
            </span>
            <div className={styles.copy}>
              <strong>{label}</strong>
              {/* Com um ponto só o marcador sobra; com vários, ele separa um do outro. */}
              <ul className={clsx(styles.items, group.points.length > 1 && styles.several)} aria-label={label}>
                {group.points.map((point) => (
                  <li key={point.id}>{point.displayText}</li>
                ))}
              </ul>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
