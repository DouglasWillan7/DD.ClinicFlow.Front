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

export const brazilianStates = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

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
  const state = address.state.trim().toUpperCase();
  return {
    ...address,
    postalCode: formatCep(address.postalCode),
    state: (brazilianStates as readonly string[]).includes(state) ? state : "",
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
