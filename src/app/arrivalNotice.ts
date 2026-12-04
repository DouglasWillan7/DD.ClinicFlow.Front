import { useState } from "react";

/** Estado de navegação que leva um aviso de sucesso para a tela de destino. */
export function arrivalNotice(message: string) {
  return { state: { notice: message } };
}

/**
 * Aviso deixado pela tela anterior ao navegar (salvar uma edição volta para a página da
 * pessoa e leva "Cadastro atualizado."). É lido uma vez e apagado do histórico, para não
 * reaparecer ao recarregar a página ou ao voltar pelo navegador.
 */
export function useArrivalNotice() {
  const [notice] = useState(() => {
    const state = window.history.state as { notice?: unknown } | null;
    if (typeof state?.notice !== "string") return undefined;
    window.history.replaceState({ ...state, notice: undefined }, "");
    return state.notice;
  });
  return notice;
}
