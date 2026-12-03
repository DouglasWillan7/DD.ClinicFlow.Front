import { onlyDigits } from "./masks";

export interface CepAddress {
  street: string;
  neighborhood: string;
  city: string;
  state: string;
}

export type CepLookupResult =
  | { kind: "found"; address: CepAddress }
  | { kind: "not-found" };

interface ViaCepResponse {
  // O serviço já devolveu `true` e passou a devolver a string "true".
  erro?: boolean | string;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
}

/**
 * Consulta pública do ViaCEP, direto do navegador: o serviço libera CORS e só recebe o CEP,
 * nada que identifique a clínica ou a pessoa. O `complemento` que ele devolve é a faixa de
 * numeração da rua ("de 612 a 1510 - lado par"), não o complemento do endereço, e fica de fora.
 * Falha de rede ou resposta inesperada lança: quem chama deixa a pessoa preencher à mão.
 */
export async function lookupCep(cep: string, signal?: AbortSignal): Promise<CepLookupResult> {
  const digits = onlyDigits(cep);
  if (digits.length !== 8) return { kind: "not-found" };

  const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`, { signal });
  if (!response.ok) throw new Error(`Consulta de CEP falhou (${response.status}).`);

  const body = (await response.json()) as ViaCepResponse;
  if (body.erro === true || body.erro === "true") return { kind: "not-found" };
  if (!body.localidade || !body.uf) throw new Error("Resposta de CEP sem cidade ou UF.");

  return {
    kind: "found",
    address: {
      street: body.logradouro?.trim() ?? "",
      neighborhood: body.bairro?.trim() ?? "",
      city: body.localidade.trim(),
      state: body.uf.trim().toUpperCase(),
    },
  };
}
