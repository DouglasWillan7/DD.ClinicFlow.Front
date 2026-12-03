import type { ClinicAddressDetails } from "../api/types";
import { formatCep, onlyDigits } from "./masks";

/** Endereço como o formulário o edita: tudo texto, vazio quando não informado. */
export interface AddressValues {
  postalCode: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
}

export type AddressErrors = Partial<Record<keyof AddressValues, string>>;

export const emptyAddress: AddressValues = {
  postalCode: "",
  street: "",
  number: "",
  complement: "",
  neighborhood: "",
  city: "",
  state: "",
};

/** Mesmos limites de `ClinicAddress` no backend; mudar um lado pede mudar o outro. */
export const addressLimits: Record<keyof AddressValues, number> = {
  postalCode: 12,
  street: 120,
  number: 10,
  complement: 60,
  neighborhood: 60,
  city: 60,
  state: 30,
};

/** UFs em ordem alfabética da sigla, que é como aparecem nas listas. */
export const brazilianStates = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA",
  "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
] as const;

export type BrazilianState = (typeof brazilianStates)[number];

export const brazilianStateNames: Record<BrazilianState, string> = {
  AC: "Acre",
  AL: "Alagoas",
  AM: "Amazonas",
  AP: "Amapá",
  BA: "Bahia",
  CE: "Ceará",
  DF: "Distrito Federal",
  ES: "Espírito Santo",
  GO: "Goiás",
  MA: "Maranhão",
  MG: "Minas Gerais",
  MS: "Mato Grosso do Sul",
  MT: "Mato Grosso",
  PA: "Pará",
  PB: "Paraíba",
  PE: "Pernambuco",
  PI: "Piauí",
  PR: "Paraná",
  RJ: "Rio de Janeiro",
  RN: "Rio Grande do Norte",
  RO: "Rondônia",
  RR: "Roraima",
  RS: "Rio Grande do Sul",
  SC: "Santa Catarina",
  SE: "Sergipe",
  SP: "São Paulo",
  TO: "Tocantins",
};

/** A sigla em maiúsculas se for uma UF; vazio para qualquer outro texto. */
export function toBrazilianState(value: string): BrazilianState | "" {
  const state = value.trim().toUpperCase();
  return (brazilianStates as readonly string[]).includes(state) ? (state as BrazilianState) : "";
}

/** A UF em maiúsculas quando o texto é uma sigla; qualquer outro texto volta só sem espaços nas pontas. */
export function normalizeRegion(value: string | null | undefined) {
  const text = value?.trim() ?? "";
  return toBrazilianState(text) || text;
}

/**
 * Opções de uma lista de UF, como `SP - São Paulo`. Um valor gravado que não é sigla (texto livre
 * anterior à lista ou região de outro país) entra no topo: sem ele o select apareceria vazio e
 * salvar o formulário apagaria o valor sem aviso.
 */
export function brazilianStateOptions(saved?: string | null) {
  const states: Array<{ value: string; label: string }> = brazilianStates.map((state) => ({
    value: state,
    label: `${state} - ${brazilianStateNames[state]}`,
  }));
  const legacy = normalizeRegion(saved);
  return legacy && !toBrazilianState(legacy) ? [{ value: legacy, label: legacy }, ...states] : states;
}

const addressFieldOrder: Array<keyof AddressValues> = [
  "postalCode",
  "street",
  "number",
  "complement",
  "neighborhood",
  "city",
  "state",
];

export function isBrazil(countryCode: string) {
  return countryCode === "BR";
}

export function isAddressBlank(address: AddressValues) {
  return addressFieldOrder.every((field) => address[field].trim() === "");
}

export function formatPostalCodeInput(countryCode: string, value: string) {
  return isBrazil(countryCode) ? formatCep(value) : value;
}

/** Ao trocar de país, o CEP e a UF só continuam valendo se couberem no formato novo. */
export function adaptAddressToCountry(countryCode: string, address: AddressValues): AddressValues {
  if (!isBrazil(countryCode)) return address;
  return {
    ...address,
    postalCode: formatCep(address.postalCode),
    state: toBrazilianState(address.state),
  };
}

/** Mesmas mensagens que a API devolve, para o erro não mudar de texto entre os dois lados. */
export function validateAddress(countryCode: string, address: AddressValues): AddressErrors {
  const errors: AddressErrors = {};
  const brazil = isBrazil(countryCode);

  if (brazil) {
    if (onlyDigits(address.postalCode).length !== 8) {
      errors.postalCode = "Informe um CEP com 8 dígitos.";
    }
  } else if (!address.postalCode.trim()) {
    errors.postalCode = "Informe o código postal.";
  }
  if (!address.street.trim()) errors.street = "Informe o logradouro.";
  if (!address.number.trim()) errors.number = "Informe o número do endereço.";
  if (!address.city.trim()) errors.city = "Informe a cidade.";
  if (brazil) {
    if (!(brazilianStates as readonly string[]).includes(address.state)) {
      errors.state = "Informe a UF do endereço.";
    }
  } else if (!address.state.trim()) {
    errors.state = "Informe o estado ou a região.";
  }
  return errors;
}

/** Primeiro erro na ordem em que os campos aparecem na tela. */
export function firstAddressError(errors: AddressErrors) {
  for (const field of addressFieldOrder) {
    if (errors[field]) return errors[field];
  }
  return undefined;
}

export function toAddressDetails(countryCode: string, address: AddressValues): ClinicAddressDetails {
  return {
    countryCode,
    postalCode: address.postalCode.trim(),
    street: address.street.trim(),
    number: address.number.trim(),
    complement: address.complement.trim() || null,
    neighborhood: address.neighborhood.trim() || null,
    city: address.city.trim(),
    state: address.state.trim(),
  };
}

export function fromAddressDetails(details: ClinicAddressDetails | null | undefined): AddressValues {
  if (!details) return emptyAddress;
  return {
    postalCode: details.postalCode,
    street: details.street,
    number: details.number,
    complement: details.complement ?? "",
    neighborhood: details.neighborhood ?? "",
    city: details.city,
    state: details.state,
  };
}
