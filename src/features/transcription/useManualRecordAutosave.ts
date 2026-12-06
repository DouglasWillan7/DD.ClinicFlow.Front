import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ConsultationRecord } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { consultationKeys } from "../patients/consultations/consultationQueries";

export type ManualSaveState = "idle" | "pending" | "saving" | "saved" | "error";

/** Espera depois da última tecla antes de enviar a evolução. */
export const manualAutosaveDelayMs = 1200;

/**
 * Evolução manual salva sozinha enquanto o médico escreve: um envio por vez, sempre do texto mais
 * recente, e `flush` para garantir o envio antes de finalizar o atendimento. Até a primeira
 * edição o texto exibido acompanha o servidor; depois, o que está na tela é a fonte da verdade.
 */
export function useManualRecordAutosave({
  appointmentId,
  serverText,
  serverSavedAtUtc,
}: {
  appointmentId: string;
  serverText: string;
  serverSavedAtUtc: string | null;
}) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [edited, setEdited] = useState<string | null>(null);
  const [state, setState] = useState<ManualSaveState>("idle");
  const [savedAtUtc, setSavedAtUtc] = useState<string | null>(null);
  const latest = useRef<string | null>(null);
  const lastSent = useRef<string | null>(null);
  const timer = useRef<number | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  // Envia até o servidor ter o texto mais recente. Se o médico voltar a escrever durante um envio,
  // o próximo fica com o temporizador, que junta as teclas seguintes num envio só.
  const send = useCallback(async () => {
    while (latest.current !== null && latest.current !== lastSent.current) {
      const text = latest.current;
      setState("saving");
      try {
        const record = await request<ConsultationRecord>(
          `/consultations/${appointmentId}/record/manual`,
          { method: "PUT", body: JSON.stringify({ text }) },
        );
        lastSent.current = text;
        queryClient.setQueryData(consultationKeys.record(appointmentId), record);
        setSavedAtUtc(record.manualTextUpdatedAtUtc);
      } catch (error) {
        setState("error");
        throw error;
      }
      if (timer.current !== null) {
        setState("pending");
        return;
      }
    }
    if (latest.current !== null && latest.current === lastSent.current) setState("saved");
  }, [appointmentId, queryClient, request]);

  // Um envio por vez: o seguinte espera o anterior terminar, tenha ele dado certo ou não.
  const save = useCallback(() => {
    const next = queue.current.catch(() => undefined).then(send);
    queue.current = next;
    return next;
  }, [send]);

  const setText = useCallback((value: string) => {
    latest.current = value;
    setEdited(value);
    setState("pending");
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void save().catch(() => undefined);
    }, manualAutosaveDelayMs);
  }, [save]);

  /** Envia já o que estiver pendente; rejeita se o servidor recusar. */
  const flush = useCallback(async () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    await save();
  }, [save]);

  // Ao sair da página, o que ainda não foi enviado segue numa última tentativa.
  const sendPendingOnLeave = useCallback(() => {
    if (timer.current === null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    void save().catch(() => undefined);
  }, [save]);
  useEffect(() => sendPendingOnLeave, [sendPendingOnLeave]);

  return {
    text: edited ?? serverText,
    setText,
    flush,
    state,
    savedAtUtc: savedAtUtc ?? serverSavedAtUtc,
  };
}
