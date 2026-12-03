import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { emptyAddress, type AddressValues } from "./address";
import { AddressFields } from "./AddressFields";
import type { CepLookupResult } from "./cepLookup";

const { lookupCepMock } = vi.hoisted(() => ({ lookupCepMock: vi.fn() }));

vi.mock("./cepLookup", () => ({ lookupCep: lookupCepMock }));

const paulista: CepLookupResult = {
  kind: "found",
  address: {
    street: "Avenida Paulista",
    neighborhood: "Bela Vista",
    city: "São Paulo",
    state: "SP",
  },
};

function Harness({
  initial = emptyAddress,
  initialCountry = "BR",
  chooseCountry = false,
}: {
  initial?: AddressValues;
  initialCountry?: string;
  chooseCountry?: boolean;
}) {
  const [value, setValue] = useState(initial);
  const [country, setCountry] = useState(initialCountry);
  return (
    <AddressFields
      legend="Endereço"
      countryCode={country}
      value={value}
      onChange={setValue}
      onCountryChange={chooseCountry ? setCountry : undefined}
    />
  );
}

describe("AddressFields", () => {
  beforeEach(() => {
    lookupCepMock.mockReset();
  });

  test("mascara o CEP, preenche o endereço e leva o foco ao número", async () => {
    const user = userEvent.setup();
    lookupCepMock.mockResolvedValue(paulista);
    render(<Harness />);

    expect(screen.getByRole("status")).toHaveTextContent("Digite o CEP para preencher o endereço.");
    await user.type(screen.getByLabelText("CEP"), "01310100");

    expect(screen.getByLabelText("CEP")).toHaveValue("01310-100");
    await waitFor(() => expect(screen.getByLabelText("Logradouro")).toHaveValue("Avenida Paulista"));
    expect(lookupCepMock).toHaveBeenCalledTimes(1);
    expect(lookupCepMock).toHaveBeenCalledWith("01310-100", expect.any(AbortSignal));
    expect(screen.getByLabelText("Bairro")).toHaveValue("Bela Vista");
    expect(screen.getByLabelText("Cidade")).toHaveValue("São Paulo");
    expect(screen.getByLabelText("UF")).toHaveValue("SP");
    expect(screen.getByLabelText("Número")).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Endereço preenchido pelo CEP. Confira e informe o número.",
    );
  });

  test("não busca antes do oitavo dígito", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(screen.getByLabelText("CEP"), "0131010");

    expect(screen.getByLabelText("CEP")).toHaveValue("01310-10");
    expect(lookupCepMock).not.toHaveBeenCalled();
  });

  test("CEP geral da cidade mantém o que foi digitado e pede o logradouro", async () => {
    const user = userEvent.setup();
    lookupCepMock.mockResolvedValue({
      kind: "found",
      address: { street: "", neighborhood: "", city: "Bananal", state: "SP" },
    });
    render(<Harness initial={{ ...emptyAddress, street: "Rua Um", neighborhood: "Centro" }} />);

    await user.type(screen.getByLabelText("CEP"), "12850000");

    await waitFor(() => expect(screen.getByLabelText("Cidade")).toHaveValue("Bananal"));
    expect(screen.getByLabelText("Logradouro")).toHaveValue("Rua Um");
    expect(screen.getByLabelText("Bairro")).toHaveValue("Centro");
    expect(screen.getByLabelText("Logradouro")).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Este CEP vale para a cidade toda.");
  });

  test("CEP não encontrado avisa e deixa preencher à mão", async () => {
    const user = userEvent.setup();
    lookupCepMock.mockResolvedValue({ kind: "not-found" });
    render(<Harness />);

    await user.type(screen.getByLabelText("CEP"), "00000000");

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "CEP não encontrado. Confira o número ou preencha o endereço.",
      ),
    );
    await user.type(screen.getByLabelText("Logradouro"), "Rua Nova");
    expect(screen.getByLabelText("Logradouro")).toHaveValue("Rua Nova");
  });

  test("falha na consulta não bloqueia o formulário", async () => {
    const user = userEvent.setup();
    lookupCepMock.mockRejectedValue(new Error("fora do ar"));
    render(<Harness />);

    await user.type(screen.getByLabelText("CEP"), "01310100");

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Não foi possível buscar o CEP agora. Preencha o endereço.",
      ),
    );
    expect(screen.getByLabelText("CEP")).toHaveValue("01310-100");
  });

  test("resposta de um CEP que já foi trocado é descartada", async () => {
    const user = userEvent.setup();
    let answerFirst: (result: CepLookupResult) => void = () => {};
    lookupCepMock
      .mockImplementationOnce(
        () => new Promise<CepLookupResult>((resolve) => { answerFirst = resolve; }),
      )
      .mockResolvedValueOnce({
        kind: "found",
        address: { street: "Avenida Rio Branco", neighborhood: "Centro", city: "Rio de Janeiro", state: "RJ" },
      });
    render(<Harness />);
    const cep = screen.getByLabelText("CEP");

    await user.type(cep, "01310100");
    await user.clear(cep);
    await user.type(cep, "20040020");
    await waitFor(() => expect(screen.getByLabelText("Cidade")).toHaveValue("Rio de Janeiro"));
    answerFirst(paulista);

    await waitFor(() => expect(lookupCepMock).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Cidade")).toHaveValue("Rio de Janeiro");
    expect(screen.getByLabelText("Logradouro")).toHaveValue("Avenida Rio Branco");
  });

  test("quem já saiu do CEP não tem o foco puxado quando a resposta chega", async () => {
    const user = userEvent.setup();
    let answer: (result: CepLookupResult) => void = () => {};
    lookupCepMock.mockImplementation(
      () => new Promise<CepLookupResult>((resolve) => { answer = resolve; }),
    );
    render(<Harness />);

    await user.type(screen.getByLabelText("CEP"), "01310100");
    await user.click(screen.getByLabelText("Complemento"));
    answer(paulista);

    await waitFor(() => expect(screen.getByLabelText("Cidade")).toHaveValue("São Paulo"));
    expect(screen.getByLabelText("Complemento")).toHaveFocus();
  });

  test("fora do Brasil não há máscara nem busca, e a região é texto", async () => {
    const user = userEvent.setup();
    render(<Harness initialCountry="PT" />);

    await user.type(screen.getByLabelText("Código postal"), "1000-001");
    await user.type(screen.getByLabelText("Estado / região"), "Lisboa");

    expect(screen.getByLabelText("Código postal")).toHaveValue("1000-001");
    expect(screen.getByLabelText("Estado / região")).toHaveValue("Lisboa");
    expect(screen.queryByLabelText("UF")).not.toBeInTheDocument();
    expect(lookupCepMock).not.toHaveBeenCalled();
  });

  test("com o país escolhido no próprio grupo, a troca ajusta os campos", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        chooseCountry
        initialCountry="PT"
        initial={{ ...emptyAddress, postalCode: "01310100", state: "Lisboa" }}
      />,
    );

    await user.selectOptions(screen.getByLabelText("País"), "BR");

    expect(screen.getByLabelText("CEP")).toHaveValue("01310-100");
    expect(screen.getByLabelText("UF")).toHaveValue("");
  });

  test("mostra o erro de cada campo", () => {
    render(
      <AddressFields
        legend="Endereço"
        countryCode="BR"
        value={emptyAddress}
        onChange={() => {}}
        errors={{ postalCode: "Informe um CEP com 8 dígitos.", number: "Informe o número do endereço." }}
      />,
    );

    expect(screen.getByLabelText("CEP")).toBeInvalid();
    expect(screen.getByText("Informe um CEP com 8 dígitos.")).toBeVisible();
    expect(screen.getByLabelText("Número")).toBeInvalid();
    expect(screen.getByRole("group", { name: "Endereço" })).toBeVisible();
  });
});
