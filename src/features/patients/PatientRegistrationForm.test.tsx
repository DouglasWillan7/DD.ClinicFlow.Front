import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { emptyPatientForm } from "./patientForm";
import { PatientRegistrationForm } from "./PatientRegistrationForm";

function renderRegistration(onSubmit = vi.fn()) {
  render(
    <PatientRegistrationForm
      initialValue={emptyPatientForm}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
      pending={false}
      serverError={null}
    />,
  );
  return onSubmit;
}

async function fillIdentity(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Nome completo"), "Marina Oliveira");
  await user.type(screen.getByLabelText("WhatsApp"), "11999990000");
  await user.type(screen.getByLabelText("Documento"), "52998224725");
  await user.type(screen.getByLabelText("E-mail"), "marina@example.test");
}

describe("PatientRegistrationForm", () => {
  test("é uma página só, com as seções de Editar cadastro, e separa cadastro de consentimento", () => {
    renderRegistration();

    for (const section of ["Identificação", "Contato", "Dados para o atendimento"]) {
      expect(screen.getByRole("region", { name: section })).toBeVisible();
    }
    // Sem etapas: todos os campos estão na tela e a ação é salvar.
    expect(screen.getByLabelText("Tipo sanguíneo")).toBeVisible();
    expect(screen.getByLabelText("Observações")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Continuar" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar paciente" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeVisible();
    // O aviso de consentimento é a explicação da seção, num balão ao lado do título.
    expect(
      screen.getByRole("button", { name: "Sobre Dados para o atendimento" }),
    ).toHaveAccessibleDescription(/acesso médico nasce apenas do consentimento/i);
    expect(screen.queryByLabelText(/médico responsável/i)).not.toBeInTheDocument();
  });

  test("submete todos os campos de uma vez, sem foto quando ela não foi escolhida", async () => {
    const user = userEvent.setup();
    const onSubmit = renderRegistration();
    await fillIdentity(user);
    await user.selectOptions(screen.getByLabelText("Tipo sanguíneo"), "ABNegative");
    await user.type(screen.getByLabelText("Observações"), "Alergia registrada");
    await user.click(screen.getByRole("button", { name: "Salvar paciente" }));

    // O campo mostra o CPF com a máscara; quem monta a requisição tira a pontuação.
    expect(onSubmit).toHaveBeenCalledWith({
      ...emptyPatientForm,
      name: "Marina Oliveira",
      phone: "+5511999990000",
      document: "529.982.247-25",
      email: "marina@example.test",
      bloodType: "ABNegative",
      notes: "Alergia registrada",
    });
  });

  test("não salva sem identidade e contato válidos", async () => {
    const user = userEvent.setup();
    const onSubmit = renderRegistration();
    await user.click(screen.getByRole("button", { name: "Salvar paciente" }));

    expect(await screen.findByText("Informe o nome completo.")).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test("com o documento travado mostra o valor consultado e permite voltar à consulta", async () => {
    const user = userEvent.setup();
    const onChangeDocument = vi.fn();
    const onSubmit = vi.fn();
    render(
      <PatientRegistrationForm
        initialValue={{ ...emptyPatientForm, document: "52998224725" }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
        pending={false}
        serverError={null}
        documentLocked
        onChangeDocument={onChangeDocument}
      />,
    );

    expect(screen.queryByLabelText("Documento")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("País do documento")).not.toBeInTheDocument();
    expect(screen.getByText("CPF 529.982.247-25")).toBeVisible();

    await user.type(screen.getByLabelText("Nome completo"), "Marina Oliveira");
    await user.type(screen.getByLabelText("WhatsApp"), "11999990000");
    await user.click(screen.getByRole("button", { name: "Salvar paciente" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      name: "Marina Oliveira",
      phone: "+5511999990000",
    });
    expect(onChangeDocument).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Alterar documento" }));
    expect(onChangeDocument).toHaveBeenCalledTimes(1);
  });
});
