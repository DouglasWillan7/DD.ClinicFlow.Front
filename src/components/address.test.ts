import { describe, expect, test } from "vitest";
import {
  adaptAddressToCountry,
  brazilianStateOptions,
  emptyAddress,
  firstAddressError,
  fromAddressDetails,
  isAddressBlank,
  normalizeRegion,
  toAddressDetails,
  validateAddress,
  type AddressValues,
} from "./address";

const paulista: AddressValues = {
  postalCode: "01310-100",
  street: "Avenida Paulista",
  number: "1000",
  complement: "",
  neighborhood: "Bela Vista",
  city: "São Paulo",
  state: "SP",
};

describe("endereço", () => {
  test("endereço brasileiro completo não tem erro", () => {
    expect(validateAddress("BR", paulista)).toEqual({});
  });

  test("aponta cada campo obrigatório que falta, com o CEP primeiro", () => {
    const errors = validateAddress("BR", { ...emptyAddress, postalCode: "0131" });

    expect(errors).toEqual({
      postalCode: "Informe um CEP com 8 dígitos.",
      street: "Informe o logradouro.",
      number: "Informe o número do endereço.",
      city: "Informe a cidade.",
      state: "Informe a UF do endereço.",
    });
    expect(firstAddressError(errors)).toBe("Informe um CEP com 8 dígitos.");
  });

  test("complemento e bairro são opcionais e viajam como nulo", () => {
    expect(toAddressDetails("BR", { ...paulista, neighborhood: " " })).toEqual({
      countryCode: "BR",
      postalCode: "01310-100",
      street: "Avenida Paulista",
      number: "1000",
      complement: null,
      neighborhood: null,
      city: "São Paulo",
      state: "SP",
    });
  });

  test("fora do Brasil o código postal e a região são texto livre", () => {
    const lisboa = { ...paulista, postalCode: "1000-001", city: "Lisboa", state: "Lisboa" };

    expect(validateAddress("PT", lisboa)).toEqual({});
    expect(validateAddress("PT", { ...lisboa, postalCode: "", state: "" })).toEqual({
      postalCode: "Informe o código postal.",
      state: "Informe o estado ou a região.",
    });
  });

  test("ao voltar para o Brasil, CEP e UF que não cabem no formato são ajustados", () => {
    expect(
      adaptAddressToCountry("BR", { ...paulista, postalCode: "01310100", state: "Lisboa" }),
    ).toMatchObject({ postalCode: "01310-100", state: "" });
    expect(adaptAddressToCountry("PT", { ...paulista, state: "Lisboa" }).state).toBe("Lisboa");
  });

  test("só é vazio quando nenhum campo foi preenchido", () => {
    expect(isAddressBlank(emptyAddress)).toBe(true);
    expect(isAddressBlank({ ...emptyAddress, complement: "Sala 2" })).toBe(false);
  });

  test("lê o endereço da API de volta para o formulário", () => {
    expect(fromAddressDetails(null)).toEqual(emptyAddress);
    expect(
      fromAddressDetails({ ...toAddressDetails("BR", paulista), complement: "Sala 12" }),
    ).toEqual({ ...paulista, complement: "Sala 12" });
  });

  test("a lista de UF traz os 27 estados e mantém no topo a região gravada que não é sigla", () => {
    const states = brazilianStateOptions();
    expect(states).toHaveLength(27);
    expect(states[0]).toEqual({ value: "AC", label: "AC - Acre" });
    expect(brazilianStateOptions(" sp ")).toEqual(states);
    expect(brazilianStateOptions("Lisboa")).toEqual([
      { value: "Lisboa", label: "Lisboa" },
      ...states,
    ]);
  });

  test("a região vira a sigla em maiúsculas quando é uma UF e fica como veio nos outros casos", () => {
    expect(normalizeRegion(" sp ")).toBe("SP");
    expect(normalizeRegion(" Lisboa ")).toBe("Lisboa");
    expect(normalizeRegion(null)).toBe("");
  });
});
