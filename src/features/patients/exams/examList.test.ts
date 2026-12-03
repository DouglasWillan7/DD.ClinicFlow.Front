import { describe, expect, test } from "vitest";
import type { PatientExamPage, PatientExamSummary } from "../../../api/types";
import { examStatusScopes, flattenExamPages, statusScopeOf, statusesForScope } from "./examList";

function exam(id: string, status: PatientExamSummary["status"]): PatientExamSummary {
  return {
    id,
    patientId: "patient-1",
    name: `Exame ${id}`,
    category: "Laboratório",
    status,
    version: 1,
    hasDocument: true,
    averageConfidence: null,
    createdAtUtc: "2026-08-01T10:00:00Z",
    updatedAtUtc: "2026-08-01T10:00:00Z",
  };
}

const page = (items: PatientExamSummary[]): PatientExamPage => ({
  items,
  nextCursor: null,
  capabilities: { canAttachDocument: true },
});

describe("recorte de estado", () => {
  test("Todos não filtra por estado", () => {
    expect(statusesForScope("all")).toEqual([]);
    expect(statusScopeOf([])).toBe("all");
  });

  test("Em aberto reúne tudo que ainda não foi validado, sem os cancelados", () => {
    const open = statusesForScope("open");
    expect([...open].sort()).toEqual(
      ["Em revisão", "Falhou", "Pendente", "Processando", "Sem análise"].sort(),
    );
    expect(statusScopeOf(open)).toBe("open");
  });

  test("Validados filtra só o histórico validado", () => {
    expect(statusesForScope("validated")).toEqual(["Validado"]);
    expect(statusScopeOf(["Validado"])).toBe("validated");
  });

  test("um estado avulso em aberto continua marcando Em aberto", () => {
    expect(statusScopeOf(["Falhou"])).toBe("open");
  });

  test("os chips seguem a ordem Todos, Em aberto, Validados", () => {
    expect(examStatusScopes.map((scope) => scope.label)).toEqual(["Todos", "Em aberto", "Validados"]);
  });
});

describe("flattenExamPages", () => {
  test("anexa páginas sem duplicar o item de fronteira", () => {
    expect(flattenExamPages([
      page([exam("one", "Pendente"), exam("shared", "Falhou")]),
      page([exam("shared", "Falhou"), exam("three", "Validado")]),
    ]).map((item) => item.id)).toEqual(["one", "shared", "three"]);
  });

  test("preserva a primeira ocorrência para manter a ordem do cursor", () => {
    const first = exam("shared", "Pendente");
    const repeated = { ...first, status: "Validado" as const };
    expect(flattenExamPages([page([first]), page([repeated])])[0].status).toBe("Pendente");
  });
});
