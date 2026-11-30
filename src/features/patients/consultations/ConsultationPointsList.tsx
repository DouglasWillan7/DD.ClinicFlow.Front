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
 * Pontos importantes salvos de um atendimento. O tema (sintoma, medicação, conduta...) é o que a
 * pessoa procura ao bater o olho, então vai em destaque, com ícone; o texto vem logo abaixo.
 * "Alerta" usa o âmbar de atenção para não se perder entre os outros.
 */
export function ConsultationPointsList({
  points,
  className,
}: {
  points: ConsultationImportantPoint[];
  className?: string;
}) {
  return (
    <ul className={clsx(styles.points, className)}>
      {points.map((point) => {
        // Categoria que a web ainda não conhece cai no ícone neutro, com o rótulo de reserva.
        const Icon = categoryIcons[point.category] ?? Bookmark;
        const alert = point.category === "Alert";
        return (
          <li key={point.id} className={clsx(alert && styles.alert)}>
            <span className={styles.icon} aria-hidden="true">
              <Icon size={17} />
            </span>
            <div className={styles.copy}>
              <strong>{getConsultationPointCategoryLabel(point.category)}</strong>
              <span>{point.displayText}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
