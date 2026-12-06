import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { ExamReferenceOption } from "../../../api/types";
import { ExamReferenceCell, ExamReferenceNotice } from "./ExamReference";

const estradiol: ExamReferenceOption[] = [
  { group: "Meninas", label: "1 a 12 anos", rangeText: "Inferior a 20 pg/mL", applied: false, relevant: false },
  { group: "Meninas", label: "12 a 19 anos", rangeText: "Inferior a 230 pg/mL", applied: false, relevant: false },
  { group: "Mulheres não grávidas", label: "Fase folicular média", rangeText: "21 a 139 pg/mL", applied: false, relevant: false },
  { group: null, label: "Homens", rangeText: "Inferior a 33 pg/mL", applied: true, relevant: false },
];

test("mostra a faixa aplicada e o critério, e só abre a tabela do laudo a pedido", async () => {
  const user = userEvent.setup();
  render(
    <ExamReferenceCell
      resultName="Estradiol"
      reference={{
        referenceText: "Inferior a 33 pg/mL",
        referenceCriterion: "Homens",
        referenceSelection: "aplicada",
        referenceOptions: estradiol,
      }}
    />,
  );

  expect(screen.getByText("Inferior a 33 pg/mL")).toBeVisible();
  expect(screen.getByText("Homens")).toBeVisible();
  expect(screen.queryByText("Fase folicular média")).not.toBeInTheDocument();
  const toggle = screen.getByRole("button", { name: "Ver as 4 faixas do laudo de Estradiol" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle).toHaveTextContent("Ver as 4 faixas do laudo");

  await user.click(toggle);

  expect(screen.getByRole("button", { name: "Ocultar as 4 faixas do laudo de Estradiol" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("Meninas")).toBeVisible();
  expect(screen.getByText("Mulheres não grávidas")).toBeVisible();
  const rows = screen.getAllByRole("listitem");
  expect(rows).toHaveLength(4);
  const applied = rows.filter((row) => row.getAttribute("data-applied") === "true");
  expect(applied).toHaveLength(1);
  // O destaque não depende só da cor: leitor de tela ouve que é a faixa aplicada.
  expect(applied[0]).toHaveTextContent("Faixa aplicada: Homens");
  expect(applied[0]).toHaveTextContent("Inferior a 33 pg/mL");
});

test("sem faixa aplicada explica o motivo e mostra só as linhas que servem ao paciente", () => {
  render(
    <ExamReferenceCell
      resultName="Triglicerídeos"
      reference={{
        referenceText: null,
        referenceSelection: "condicional",
        referenceOptions: [
          { group: "Adultos acima de 20 anos", label: "Com jejum", rangeText: "Inferior a 150 mg/dL", applied: false, relevant: true },
          { group: "Adultos acima de 20 anos", label: "Sem jejum", rangeText: "Inferior a 175 mg/dL", applied: false, relevant: true },
          { group: "0 a 9 anos", label: "Com jejum", rangeText: "Inferior a 75 mg/dL", applied: false, relevant: false },
        ],
      }}
    />,
  );

  expect(screen.getByText("Depende de condição clínica")).toBeVisible();
  expect(screen.getByText("Com jejum: Inferior a 150 mg/dL")).toBeVisible();
  expect(screen.getByText("Sem jejum: Inferior a 175 mg/dL")).toBeVisible();
  expect(screen.queryByText(/Inferior a 75 mg/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ver as 3 faixas do laudo de Triglicerídeos" })).toBeVisible();
});

test("referência de uma linha só, ou ausente, não ganha botão", () => {
  const { rerender } = render(<ExamReferenceCell resultName="Glicose" reference={{ referenceText: "70 a 99 mg/dL" }} />);
  expect(screen.getByText("70 a 99 mg/dL")).toBeVisible();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();

  rerender(<ExamReferenceCell resultName="VPM" reference={{ referenceText: null }} />);
  expect(screen.getByText("Não informada")).toBeVisible();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("aviso de divergência conta os resultados e oferece aplicar o cadastro a quem pode", async () => {
  const user = userEvent.setup();
  const onApply = vi.fn();
  const context = { patientMismatch: true, pendingCount: 9, registrationApplied: false };
  const { rerender } = render(<ExamReferenceNotice context={context} onApply={onApply} />);

  const notice = screen.getByRole("complementary", { name: "Faixas de referência e cadastro do paciente" });
  expect(notice).toHaveTextContent("Os dados do paciente no laudo divergem do cadastro.");
  expect(notice).toHaveTextContent("As faixas por sexo e idade não foram aplicadas a 9 resultados.");
  await user.click(within(notice).getByRole("button", { name: "Aplicar faixas pelo cadastro" }));
  expect(onApply).toHaveBeenCalledTimes(1);

  // Quem só lê o laudo vê o motivo, sem a ação.
  rerender(<ExamReferenceNotice context={context} />);
  expect(screen.queryByRole("button", { name: "Aplicar faixas pelo cadastro" })).not.toBeInTheDocument();

  rerender(<ExamReferenceNotice context={context} onApply={onApply} error="O exame foi alterado por outro usuário." />);
  expect(screen.getByRole("alert")).toHaveTextContent("O exame foi alterado por outro usuário.");
});

test("depois de aplicado o aviso registra a decisão e não oferece a ação de novo", () => {
  render(
    <ExamReferenceNotice
      context={{ patientMismatch: true, pendingCount: 0, registrationApplied: true }}
      onApply={vi.fn()}
    />,
  );

  expect(screen.getByText("Faixas por sexo e idade aplicadas pelo cadastro.")).toBeVisible();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("laudo que confere com o cadastro não mostra aviso, e a revisão não repete a divergência simples", () => {
  const { container, rerender } = render(
    <ExamReferenceNotice context={{ patientMismatch: false, pendingCount: 0, registrationApplied: false }} />,
  );
  expect(container).toBeEmptyDOMElement();

  rerender(<ExamReferenceNotice context={{ patientMismatch: true, pendingCount: 0, registrationApplied: false }} />);
  expect(screen.getByText("Os dados do paciente no laudo divergem do cadastro.")).toBeVisible();

  rerender(
    <ExamReferenceNotice
      context={{ patientMismatch: true, pendingCount: 0, registrationApplied: false }}
      hidePlainMismatch
    />,
  );
  expect(container).toBeEmptyDOMElement();
});
