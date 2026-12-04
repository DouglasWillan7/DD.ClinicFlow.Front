import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { Field } from "./Field";
import { FormSection } from "./FormSection";

test("a explicação da seção é um botão de informação descrito pelo texto, não um parágrafo fixo", () => {
  render(
    <FormSection id="identity" marker="i" title="Identificação" info="Nome e documento da pessoa.">
      <span>campos</span>
    </FormSection>,
  );

  const info = screen.getByRole("button", { name: "Sobre Identificação" });
  expect(info).toHaveAccessibleDescription("Nome e documento da pessoa.");
  expect(screen.getByRole("tooltip", { hidden: true })).toHaveTextContent("Nome e documento da pessoa.");
  // Fechado até o mouse ou o foco chegarem ao ícone.
  expect(screen.getByRole("tooltip", { hidden: true })).not.toBeVisible();
  // A seção continua nomeada só pelo título.
  expect(screen.getByRole("region", { name: "Identificação" })).toBeVisible();
});

test("texto que é o conteúdo da seção continua visível", () => {
  render(
    <FormSection id="notice" marker="i" title="Foto não salva" description="Envie a foto de novo." />,
  );

  expect(screen.getByText("Envie a foto de novo.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Sobre Foto não salva" })).not.toBeInTheDocument();
});

test("dica do campo em balão: sai de baixo do campo, sem ícone focável, e ainda descreve o campo", () => {
  render(<Field label="Telefone" name="phone" hint="DDI, código de área e número." hintAs="tooltip" />);

  const input = screen.getByLabelText("Telefone");
  expect(input).toHaveAccessibleDescription("DDI, código de área e número.");
  // Sem parada de Tab extra: o balão abre quando o próprio campo recebe foco.
  expect(screen.queryByRole("button", { name: "Sobre Telefone" })).not.toBeInTheDocument();
  expect(screen.getByRole("tooltip", { hidden: true })).toHaveTextContent("DDI, código de área e número.");
});

test("com erro o campo passa a ser descrito pelo erro, que fica visível", () => {
  render(
    <Field
      label="Telefone"
      name="phone"
      hint="DDI, código de área e número."
      hintAs="tooltip"
      error="Informe o telefone."
    />,
  );

  expect(screen.getByLabelText("Telefone")).toHaveAccessibleDescription("Informe o telefone.");
  expect(screen.getByText("Informe o telefone.")).toBeVisible();
});

test("sem hintAs a dica continua em texto abaixo do campo", () => {
  render(<Field label="E-mail" name="email" hint="Usado para o convite." />);

  expect(screen.getByText("Usado para o convite.")).toBeVisible();
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});
