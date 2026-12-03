import { QueryClient } from "@tanstack/react-query";

/**
 * Cache de consultas do app, um só por aba. Fica em módulo próprio para os testes de rota
 * poderem esvaziá-lo entre um caso e outro: eles trocam a sessão direto no armazenamento, sem
 * passar pelo login, que é quem esvazia o cache no uso real.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: 0 },
  },
});
