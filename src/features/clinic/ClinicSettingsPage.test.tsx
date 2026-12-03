import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Clinic, OnboardingStatus } from "../../api/types";
import { ClinicSettingsPage } from "./ClinicSettingsPage";

let requestMock = vi.fn();
const { lookupCepMock } = vi.hoisted(() => ({ lookupCepMock: vi.fn() }));

vi.mock("../../components/cepLookup", () => ({ lookupCep: lookupCepMock }));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ request: requestMock }),
}));

const clinic: Clinic = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Clínica Horizonte",
  timeZoneId: "America/Sao_Paulo",
  phone: "+551130000000",
  address: "Rua das Flores, 100, São Paulo",
  plan: "Clinic",
  subscriptionStatus: "Active",
  maxDoctors: 10,
  createdAtUtc: "2026-08-01T12:00:00Z",
};

const structuredClinic: Clinic = {
  ...clinic,
  address: "Avenida Paulista, 1000, Sala 12 - Bela Vista, São Paulo - SP, CEP 01310-100",
  addressDetails: {
    countryCode: "BR",
    postalCode: "01310-100",
    street: "Avenida Paulista",
    number: "1000",
    complement: "Sala 12",
    neighborhood: "Bela Vista",
    city: "São Paulo",
    state: "SP",
  },
};

let loadedClinic: Clinic;
let savedBody: Record<string, unknown> | undefined;
let onboarding: OnboardingStatus;

const pendingOnboarding: OnboardingStatus = {
  completed: false,
  completedCount: 1,
  totalCount: 2,
  steps: [
    { code: "clinic", label: "Completar dados da clínica", path: "/app/configuracoes/clinica/dados", completed: true, blocked: false },
    { code: "whatsapp", label: "Conectar as confirmações por WhatsApp", path: "/app/configuracoes/clinica/whatsapp", completed: false, blocked: false },
  ],
};

function QueryHarness({ children }: PropsWithChildren) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  savedBody = undefined;
  loadedClinic = clinic;
  lookupCepMock.mockReset();
  onboarding = { ...pendingOnboarding, completed: true, completedCount: 2 };
  requestMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === "/clinics/current" && init?.method === "PUT") {
      savedBody = JSON.parse(String(init.body));
      return { ...loadedClinic, ...savedBody };
    }
    if (path === "/clinics/current/exam-analysis" && init?.method === "PUT") {
      savedBody = JSON.parse(String(init.body));
      return { ...clinic, aiExamAnalysisEnabled: savedBody?.enabled };
    }
    if (path === "/clinics/current") return loadedClinic;
    if (path === "/onboarding/status") return onboarding;
    throw new Error(`Rota inesperada: ${path}`);
  });
});

describe("ClinicSettingsPage", () => {
  test("carrega, mascara e salva o telefone internacional em E.164", async () => {
    const user = userEvent.setup();
    render(
      <QueryHarness>
        <ClinicSettingsPage />
      </QueryHarness>,
    );

    const phone = await screen.findByLabelText("Telefone");
    const country = screen.getByLabelText("País ou região do telefone");

    expect(country).toHaveValue("BR");
    await waitFor(() => expect(phone).toHaveValue("(11) 3000-0000"));
    expect(screen.getByText("🇧🇷")).toBeVisible();
    expect(screen.getByText("+55")).toBeVisible();

    await user.clear(phone);
    await user.selectOptions(country, "PT");
    await user.type(phone, "912345678");
    await user.click(screen.getByRole("button", { name: "Salvar dados" }));

    await waitFor(() =>
      expect(savedBody).toMatchObject({ phone: "+351912345678" }),
    );
    expect(await screen.findByText("Dados atualizados.")).toBeVisible();
  });

  test("leva à seção de convênios da clínica", async () => {
    render(
      <QueryHarness>
        <ClinicSettingsPage />
      </QueryHarness>,
    );

    const tabs = await screen.findByRole("navigation", { name: "Configuração da clínica" });
    expect(within(tabs).getByRole("link", { name: "Convênios" })).toHaveAttribute(
      "href",
      "/app/configuracoes/clinica/convenios",
    );
    expect(within(tabs).getByRole("link", { name: "Dados da clínica" })).toHaveAttribute(
      "href",
      "/app/configuracoes/clinica/dados",
    );
    expect(within(tabs).getByRole("link", { name: "WhatsApp" })).toHaveAttribute(
      "href",
      "/app/configuracoes/clinica/whatsapp",
    );
  });

  test("desliga e religa a análise de laudos por IA salvando na hora", async () => {
    const user = userEvent.setup();
    render(
      <QueryHarness>
        <ClinicSettingsPage />
      </QueryHarness>,
    );

    // Clínica anterior à opção não traz o campo: a análise nasce ligada.
    const option = await screen.findByRole("checkbox", { name: /Permitir análise por IA/ });
    expect(option).toBeChecked();

    await user.click(option);

    await waitFor(() => expect(savedBody).toEqual({ enabled: false }));
    await waitFor(() => expect(option).not.toBeChecked());
    expect(screen.getByText(/Os laudos são apenas guardados/)).toBeInTheDocument();
    expect(requestMock).toHaveBeenCalledWith("/clinics/current/exam-analysis", {
      method: "PUT",
      body: JSON.stringify({ enabled: false }),
    });

    await user.click(option);
    await waitFor(() => expect(savedBody).toEqual({ enabled: true }));
    await waitFor(() => expect(option).toBeChecked());
  });

  test("com tudo configurado, não oferece a aba de primeiros passos", async () => {
    render(
      <QueryHarness>
        <ClinicSettingsPage />
      </QueryHarness>,
    );

    await screen.findByLabelText("Telefone");
    await waitFor(() =>
      expect(requestMock).toHaveBeenCalledWith("/onboarding/status"),
    );
    const tabs = screen.getByRole("navigation", { name: "Configuração da clínica" });
    expect(within(tabs).queryByRole("link", { name: "Primeiros passos" })).not.toBeInTheDocument();
    expect(within(tabs).getAllByRole("link")[0]).toHaveTextContent("Dados da clínica");
  });

  test("com etapa pendente, primeiros passos é a primeira aba e abre o índice da configuração", async () => {
    onboarding = pendingOnboarding;
    render(
      <QueryHarness>
        <ClinicSettingsPage />
      </QueryHarness>,
    );

    const tabs = await screen.findByRole("navigation", { name: "Configuração da clínica" });
    const firstSteps = await within(tabs).findByRole("link", { name: "Primeiros passos" });
    expect(firstSteps).toHaveAttribute("href", "/app/configuracoes/clinica");
    expect(within(tabs).getAllByRole("link")[0]).toBe(firstSteps);
  });

  test("clínica com endereço em campos carrega cada campo e salva o CEP novo", async () => {
    const user = userEvent.setup();
    loadedClinic = structuredClinic;
    lookupCepMock.mockResolvedValue({
      kind: "found",
      address: {
        street: "Avenida Rio Branco",
        neighborhood: "Centro",
        city: "Rio de Janeiro",
        state: "RJ",
      },
    });
    render(
      <QueryHarness>
        <ClinicSettingsPage />
      </QueryHarness>,
    );

    const cep = await screen.findByLabelText("CEP");
    await waitFor(() => expect(cep).toHaveValue("01310-100"));
    expect(screen.getByLabelText("País")).toHaveValue("BR");
    expect(screen.getByLabelText("Logradouro")).toHaveValue("Avenida Paulista");
    expect(screen.getByLabelText("Complemento")).toHaveValue("Sala 12");
    expect(screen.getByLabelText("UF")).toHaveValue("SP");
    expect(screen.queryByText(/Endereço atual/)).not.toBeInTheDocument();
    // Carregar a clínica não dispara busca: ela só acontece quando alguém digita o CEP.
    expect(lookupCepMock).not.toHaveBeenCalled();

    await user.clear(cep);
    await user.type(cep, "20040020");
    await waitFor(() =>
      expect(screen.getByLabelText("Logradouro")).toHaveValue("Avenida Rio Branco"),
    );
    const number = screen.getByLabelText("Número");
    await user.clear(number);
    await user.type(number, "156");
    await user.clear(screen.getByLabelText("Complemento"));
    await user.click(screen.getByRole("button", { name: "Salvar dados" }));

    await waitFor(() =>
      expect(savedBody).toEqual({
        name: "Clínica Horizonte",
        phone: "+551130000000",
        timeZoneId: "America/Sao_Paulo",
        address: structuredClinic.address,
        addressDetails: {
          countryCode: "BR",
          postalCode: "20040-020",
          street: "Avenida Rio Branco",
          number: "156",
          complement: null,
          neighborhood: "Centro",
          city: "Rio de Janeiro",
          state: "RJ",
        },
      }),
    );
  });

  test("clínica antiga mostra o texto livre e salva sem redigitar o endereço", async () => {
    const user = userEvent.setup();
    render(
      <QueryHarness>
        <ClinicSettingsPage />
      </QueryHarness>,
    );

    expect(await screen.findByText("Rua das Flores, 100, São Paulo")).toBeVisible();
    expect(screen.getByLabelText("CEP")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Salvar dados" }));

    await waitFor(() =>
      expect(savedBody).toMatchObject({
        address: "Rua das Flores, 100, São Paulo",
        addressDetails: null,
      }),
    );
  });

  test("endereço começado e incompleto aponta os campos que faltam", async () => {
    const user = userEvent.setup();
    lookupCepMock.mockResolvedValue({ kind: "not-found" });
    render(
      <QueryHarness>
        <ClinicSettingsPage />
      </QueryHarness>,
    );

    await user.type(await screen.findByLabelText("CEP"), "00000000");
    await user.click(screen.getByRole("button", { name: "Salvar dados" }));

    expect(await screen.findByText("Informe o logradouro.")).toBeVisible();
    expect(screen.getByText("Informe o número do endereço.")).toBeVisible();
    expect(screen.getByText("Informe a UF do endereço.")).toBeVisible();
    expect(screen.getByLabelText("Cidade")).toBeInvalid();
    expect(savedBody).toBeUndefined();
  });

  test("clínica sem endereço nenhum precisa informá-lo", async () => {
    const user = userEvent.setup();
    loadedClinic = { ...clinic, address: null };
    render(
      <QueryHarness>
        <ClinicSettingsPage />
      </QueryHarness>,
    );

    await screen.findByLabelText("CEP");
    await waitFor(() => expect(screen.getByLabelText("Telefone")).toHaveValue("(11) 3000-0000"));
    await user.click(screen.getByRole("button", { name: "Salvar dados" }));

    expect(await screen.findByText("Informe o endereço da clínica.")).toBeVisible();
    expect(savedBody).toBeUndefined();
  });

  test("não envia um número impossível para o país selecionado", async () => {
    const user = userEvent.setup();
    render(
      <QueryHarness>
        <ClinicSettingsPage />
      </QueryHarness>,
    );

    const phone = await screen.findByLabelText("Telefone");
    await user.clear(phone);
    await user.type(phone, "123");
    await user.click(screen.getByRole("button", { name: "Salvar dados" }));

    expect(
      await screen.findByText(
        "Informe um telefone válido para o país selecionado.",
      ),
    ).toBeVisible();
    expect(savedBody).toBeUndefined();
  });
});
