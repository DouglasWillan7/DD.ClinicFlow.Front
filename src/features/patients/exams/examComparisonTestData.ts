import type { PatientExamComparisonTransport } from "./examComparison";

export const marchExamId = "exam-march";
export const julyExamId = "exam-july";
export const novemberExamId = "exam-november";
export const urineExamId = "exam-urine";

/** Três coletas: glicose em todas, vitamina D em duas, creatinina no sangue e na urina. */
export function comparisonPayload(): PatientExamComparisonTransport {
  return {
    series: [
      {
        key: "catalog:GLICOSE|unit:MG/DL",
        catalogCode: "GLICOSE",
        name: "Glicose em jejum",
        subtitle: null,
        unit: "mg/dL",
        referenceText: "70 a 99",
        referenceCriterion: null,
        referenceSelection: "aplicada",
        referenceOptions: [],
        points: [
          { examId: marchExamId, date: "2026-03-10", numericValue: 118, valueText: "118", referenceState: "elevado", deltaPercent: null },
          { examId: julyExamId, date: "2026-07-14", numericValue: 104, valueText: "104", referenceState: "elevado", deltaPercent: -11.86 },
          { examId: novemberExamId, date: "2026-11-24", numericValue: 96, valueText: "96", referenceState: "normal", deltaPercent: -7.69 },
        ],
      },
      {
        key: "catalog:VITD|unit:NG/ML",
        catalogCode: "VITD",
        name: "Vitamina D",
        subtitle: null,
        unit: "ng/mL",
        referenceText: "30 a 60",
        referenceCriterion: null,
        referenceSelection: "aplicada",
        referenceOptions: [],
        points: [
          { examId: marchExamId, date: "2026-03-10", numericValue: 18, valueText: "18", referenceState: "baixo", deltaPercent: null },
          { examId: novemberExamId, date: "2026-11-24", numericValue: 27, valueText: "27", referenceState: "baixo", deltaPercent: 50 },
        ],
      },
      {
        key: "catalog:CREATININA|unit:MG/DL",
        catalogCode: "CREATININA",
        name: "Creatinina",
        subtitle: "Soro",
        unit: "mg/dL",
        referenceText: "0,60 a 1,10",
        referenceCriterion: "Mulheres adultas",
        referenceSelection: "aplicada",
        referenceOptions: [],
        points: [
          { examId: novemberExamId, date: "2026-11-24", numericValue: 0.88, valueText: "0,88", referenceState: "normal", deltaPercent: null },
        ],
      },
      {
        key: "catalog:CREATININA|unit:MG/DL|material:URINA",
        catalogCode: "CREATININA",
        name: "Creatinina",
        subtitle: "Urina",
        unit: "mg/dL",
        referenceText: null,
        referenceCriterion: null,
        referenceSelection: null,
        referenceOptions: [],
        points: [
          { examId: urineExamId, date: "2026-07-14", numericValue: null, valueText: "Ausente", referenceState: "indeterminado", deltaPercent: null },
          { examId: novemberExamId, date: "2026-11-24", numericValue: 104, valueText: "104", referenceState: "limítrofe", deltaPercent: null },
        ],
      },
    ],
  };
}
