import { afterEach, describe, expect, test, vi } from "vitest";
import { lookupCep } from "./cepLookup";

function respondWith(body: unknown, ok = true) {
  const fetchMock = vi.fn(async () => ({ ok, status: ok ? 200 : 502, json: async () => body }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("lookupCep", () => {
  test("consulta só os dígitos e devolve rua, bairro, cidade e UF", async () => {
    const fetchMock = respondWith({
      cep: "01310-100",
      logradouro: "Avenida Paulista",
      complemento: "de 612 a 1510 - lado par",
      bairro: "Bela Vista",
      localidade: "São Paulo",
      uf: "SP",
    });

    const result = await lookupCep("01310-100");

    expect(fetchMock).toHaveBeenCalledWith("https://viacep.com.br/ws/01310100/json/", {
      signal: undefined,
    });
    expect(result).toEqual({
      kind: "found",
      address: {
        street: "Avenida Paulista",
        neighborhood: "Bela Vista",
        city: "São Paulo",
        state: "SP",
      },
    });
  });

  test("CEP geral de cidade vem sem rua nem bairro", async () => {
    respondWith({ logradouro: "", bairro: "", localidade: "Bananal", uf: "SP" });

    expect(await lookupCep("12850000")).toEqual({
      kind: "found",
      address: { street: "", neighborhood: "", city: "Bananal", state: "SP" },
    });
  });

  test("CEP inexistente é não encontrado, nos dois formatos de erro do serviço", async () => {
    respondWith({ erro: "true" });
    expect(await lookupCep("00000000")).toEqual({ kind: "not-found" });

    respondWith({ erro: true });
    expect(await lookupCep("00000000")).toEqual({ kind: "not-found" });
  });

  test("CEP incompleto nem chega a consultar", async () => {
    const fetchMock = respondWith({});

    expect(await lookupCep("0131")).toEqual({ kind: "not-found" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("serviço fora do ar lança para a tela pedir o preenchimento manual", async () => {
    respondWith({}, false);

    await expect(lookupCep("01310100")).rejects.toThrow("Consulta de CEP falhou (502).");
  });
});
