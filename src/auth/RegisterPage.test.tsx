import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ApiError } from "../api/client";
import { RegisterPage } from "./RegisterPage";

const { navigateMock, registerClinicOwnerMock, lookupCepMock } = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  registerClinicOwnerMock: vi.fn(),
  lookupCepMock: vi.fn(),
}));

vi.mock("../components/cepLookup", () => ({ lookupCep: lookupCepMock }));

vi.mock("./AuthProvider", () => ({
  useAuth: () => ({ registerClinicOwner: registerClinicOwnerMock }),
}));

vi.mock("../app/navigation", () => ({
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => navigateMock,
}));

async function reachProfessionalStep(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Nome completo"), "Marina Lopes");
  await user.type(screen.getByLabelText("Documento"), "52998224725");
  await user.type(screen.getByLabelText("E-mail nesta clínica"), "marina@clinica.com.br");
  await user.type(screen.getByLabelText("Telefone nesta clínica"), "11999999999");
  await user.type(screen.getByLabelText("Senha"), "Senha123!");
  await user.type(screen.getByLabelText("Repita sua senha"), "Senha123!");
  await user.click(screen.getByRole("button", { name: "Continuar" }));
}

async function reachClinicStep(user: ReturnType<typeof userEvent.setup>) {
  await reachProfessionalStep(user);
  await user.type(screen.getByLabelText("Número do registro"), "123456");
  await user.selectOptions(screen.getByLabelText("Região / UF"), "SP");
  await user.selectOptions(screen.getByLabelText("Especialidade"), "Gastroenterologia");
  await user.type(screen.getByLabelText("RQE, se tiver"), "RQE 54.321");
  await user.click(screen.getByRole("button", { name: "Continuar" }));
}

describe("RegisterPage", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    registerClinicOwnerMock.mockReset();
    lookupCepMock.mockReset();
    lookupCepMock.mockResolvedValue({
      kind: "found",
      address: {
        street: "Avenida Paulista",
        neighborhood: "Bela Vista",
        city: "São Paulo",
        state: "SP",
      },
    });
  });

  test("usa documento como login e exige os contatos do vínculo", async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);

    expect(screen.getByText(/O documento será seu login/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Informe seu nome para continuar.");
    expect(registerClinicOwnerMock).not.toHaveBeenCalled();
  });

  test("preserva os valores ao avançar e voltar", async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);
    await reachProfessionalStep(user);

    expect(screen.getByRole("heading", { name: "Seu perfil profissional" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Voltar" }));

    expect(screen.getByLabelText("Nome completo")).toHaveValue("Marina Lopes");
    expect(screen.getByLabelText("Documento")).toHaveValue("529.982.247-25");
    expect(screen.getByLabelText("E-mail nesta clínica")).toHaveValue("marina@clinica.com.br");
  });

  test("o CPF ganha a máscara enquanto é digitado e a perde ao trocar para passaporte", async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);
    const document = screen.getByLabelText("Documento");

    await user.type(document, "5299");
    expect(document).toHaveValue("529.9");
    await user.type(document, "8224725999");
    expect(document).toHaveValue("529.982.247-25");
    // Apagar os dois dígitos finais leva o hífen junto, sem deixá-lo pendurado.
    await user.type(document, "{Backspace}{Backspace}");
    expect(document).toHaveValue("529.982.247");

    await user.selectOptions(screen.getByLabelText("Tipo"), "PASSPORT");
    await user.clear(document);
    await user.type(document, "FX123456");
    expect(document).toHaveValue("FX123456");

    await user.selectOptions(screen.getByLabelText("Tipo"), "CPF");
    expect(document).toHaveValue("123.456");
  });

  test("RQE sem especialidade não avança: pede a especialidade a que ele se refere", async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);
    await reachProfessionalStep(user);
    await user.type(screen.getByLabelText("Número do registro"), "123456");
    await user.type(screen.getByLabelText("RQE, se tiver"), "54321");
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.getByText("Selecione a especialidade a que o RQE se refere.")).toBeVisible();
    expect(screen.getByLabelText("RQE, se tiver")).toHaveValue("54321");
  });

  test("registro profissional no Brasil escolhe a UF numa lista com todos os estados", async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);
    await reachProfessionalStep(user);

    const region = screen.getByLabelText("Região / UF");
    const options = within(region).getAllByRole("option");
    expect(options).toHaveLength(28);
    expect(options[0]).toHaveTextContent("Selecione");
    expect(within(region).getByRole("option", { name: "AC - Acre" })).toHaveValue("AC");
    expect(within(region).getByRole("option", { name: "DF - Distrito Federal" })).toHaveValue("DF");
    expect(within(region).getByRole("option", { name: "TO - Tocantins" })).toHaveValue("TO");

    await user.selectOptions(region, "RJ - Rio de Janeiro");
    expect(region).toHaveValue("RJ");
  });

  test("registro profissional de outro país volta a ser texto, e a UF não vira região", async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);
    await reachProfessionalStep(user);
    await user.selectOptions(screen.getByLabelText("Região / UF"), "SP");

    await user.selectOptions(screen.getByLabelText("País do registro"), "PT");
    const region = screen.getByLabelText("Região / UF");
    expect(region.tagName).toBe("INPUT");
    await user.clear(region);
    await user.type(region, "Lisboa");

    // Voltando ao Brasil, "Lisboa" não é uma UF: a lista começa sem escolha.
    await user.selectOptions(screen.getByLabelText("País do registro"), "BR");
    expect(screen.getByLabelText("Região / UF")).toHaveValue("");
  });

  test("cria a identidade, o perfil médico e a clínica pelo contrato v2", async () => {
    const user = userEvent.setup();
    registerClinicOwnerMock.mockResolvedValue({});
    render(<RegisterPage />);
    await reachClinicStep(user);

    await user.type(screen.getByLabelText("Nome da clínica"), "Clínica Horizonte");
    await user.type(screen.getByLabelText("Registro da clínica"), "11444777000161");
    expect(screen.getByLabelText("Registro da clínica")).toHaveValue("11.444.777/0001-61");
    await user.type(screen.getByLabelText("CEP"), "01310100");
    expect(await screen.findByDisplayValue("Avenida Paulista")).toBeVisible();
    await user.type(screen.getByLabelText("Número"), "1000");
    await user.type(screen.getByLabelText("Complemento"), "Sala 12");
    await user.click(screen.getByText(/Li e aceito/));
    await user.click(screen.getByRole("button", { name: "Concluir cadastro" }));

    expect(registerClinicOwnerMock).toHaveBeenCalledWith({
      countryCode: "BR",
      documentType: "CPF",
      document: "52998224725",
      name: "Marina Lopes",
      email: "marina@clinica.com.br",
      phone: "+5511999999999",
      password: "Senha123!",
      plan: "Clinic",
      clinicName: "Clínica Horizonte",
      clinicRegistrationCountryCode: "BR",
      clinicRegistrationType: "CNPJ",
      clinicRegistrationNumber: "11.444.777/0001-61",
      clinicAddress: null,
      clinicAddressDetails: {
        countryCode: "BR",
        postalCode: "01310-100",
        street: "Avenida Paulista",
        number: "1000",
        complement: "Sala 12",
        neighborhood: "Bela Vista",
        city: "São Paulo",
        state: "SP",
      },
      professionalAuthority: "CRM",
      professionalRegistrationNumber: "123456",
      professionalRegistrationRegion: "SP",
      professionalRegistrationCountryCode: "BR",
      specialty: "Gastroenterologia",
      rqe: "54321",
      defaultAppointmentDurationMinutes: 30,
      termsAccepted: true,
      termsVersion: "clinicflow-terms-v1",
    });
    expect(navigateMock).toHaveBeenCalledWith("/app/configuracoes/clinica", { replace: true });
  });

  test("endereço começado e incompleto não conclui: pede o que falta", async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);
    await reachClinicStep(user);
    await user.type(screen.getByLabelText("Nome da clínica"), "Clínica Horizonte");
    await user.type(screen.getByLabelText("Registro da clínica"), "11444777000161");
    await user.type(screen.getByLabelText("CEP"), "01310100");
    expect(await screen.findByDisplayValue("Avenida Paulista")).toBeVisible();
    await user.click(screen.getByText(/Li e aceito/));
    await user.click(screen.getByRole("button", { name: "Concluir cadastro" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Informe o número do endereço.");
    expect(registerClinicOwnerMock).not.toHaveBeenCalled();
  });

  test("sem endereço o cadastro segue, com os dois campos de endereço nulos", async () => {
    const user = userEvent.setup();
    registerClinicOwnerMock.mockResolvedValue({});
    render(<RegisterPage />);
    await reachClinicStep(user);
    await user.type(screen.getByLabelText("Nome da clínica"), "Clínica Horizonte");
    await user.type(screen.getByLabelText("Registro da clínica"), "11444777000161");
    await user.click(screen.getByText(/Li e aceito/));
    await user.click(screen.getByRole("button", { name: "Concluir cadastro" }));

    expect(registerClinicOwnerMock).toHaveBeenCalledWith(
      expect.objectContaining({ clinicAddress: null, clinicAddressDetails: null }),
    );
    expect(lookupCepMock).not.toHaveBeenCalled();
  });

  test("clínica de outro país troca CEP e UF por código postal e região, sem busca", async () => {
    const user = userEvent.setup();
    registerClinicOwnerMock.mockResolvedValue({});
    render(<RegisterPage />);
    await reachClinicStep(user);
    await user.type(screen.getByLabelText("Nome da clínica"), "Clínica Tejo");
    await user.selectOptions(screen.getByLabelText("País do registro"), "PT");
    await user.type(screen.getByLabelText("Registro da clínica"), "501234567");
    await user.type(screen.getByLabelText("Código postal"), "1000-001");
    await user.type(screen.getByLabelText("Logradouro"), "Avenida da Liberdade");
    await user.type(screen.getByLabelText("Número"), "10");
    await user.type(screen.getByLabelText("Cidade"), "Lisboa");
    await user.type(screen.getByLabelText("Estado / região"), "Lisboa");
    await user.click(screen.getByText(/Li e aceito/));
    await user.click(screen.getByRole("button", { name: "Concluir cadastro" }));

    expect(lookupCepMock).not.toHaveBeenCalled();
    expect(registerClinicOwnerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        clinicRegistrationNumber: "501234567",
        clinicAddressDetails: {
          countryCode: "PT",
          postalCode: "1000-001",
          street: "Avenida da Liberdade",
          number: "10",
          complement: null,
          neighborhood: null,
          city: "Lisboa",
          state: "Lisboa",
        },
      }),
    );
  });

  test("preserva o formulário e mostra conflito retornado pela API", async () => {
    const user = userEvent.setup();
    registerClinicOwnerMock.mockRejectedValue(
      new ApiError("Já existe uma conta com esse documento.", 409),
    );
    render(<RegisterPage />);
    await reachClinicStep(user);
    await user.type(screen.getByLabelText("Nome da clínica"), "Clínica Horizonte");
    await user.type(screen.getByLabelText("Registro da clínica"), "11.444.777/0001-61");
    await user.click(screen.getByText(/Li e aceito/));
    await user.click(screen.getByRole("button", { name: "Concluir cadastro" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Já existe uma conta com esse documento.",
    );
    expect(screen.getByLabelText("Nome da clínica")).toHaveValue("Clínica Horizonte");
    expect(navigateMock).not.toHaveBeenCalled();
  });
});
