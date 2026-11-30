import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CreateDoctorScheduleBlockRequest,
  DoctorSchedule,
  DoctorScheduleBlock,
} from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";

/**
 * Grade e ausências do médico, com as ações de bloquear e liberar. Compartilhado pelo cartão
 * de Ausências e pelo menu do botão direito no calendário, para os dois refrescarem a agenda
 * do mesmo jeito.
 */
export function useDoctorBlocks(doctorId: string, enabled = true) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const scheduleKey = ["doctor-schedule", doctorId] as const;

  const schedule = useQuery({
    queryKey: scheduleKey,
    enabled: Boolean(doctorId) && enabled,
    queryFn: () => request<DoctorSchedule>(`/doctors/${doctorId}/schedule`),
  });

  async function refreshAgenda() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: scheduleKey }),
      // Calendário e horários do dia leem ["availability", médico, mês | dia]: sem isso o
      // bloqueio só aparecia depois de recarregar a página.
      queryClient.invalidateQueries({ queryKey: ["availability", doctorId] }),
    ]);
  }

  const addBlock = useMutation({
    mutationFn: (payload: CreateDoctorScheduleBlockRequest) =>
      request<DoctorScheduleBlock>(`/doctors/${doctorId}/schedule/blocks`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: refreshAgenda,
  });

  const removeBlock = useMutation({
    mutationFn: (block: DoctorScheduleBlock) =>
      request<void>(`/doctors/${doctorId}/schedule/blocks/${block.id}`, {
        method: "DELETE",
      }),
    onSuccess: refreshAgenda,
  });

  return { schedule, addBlock, removeBlock };
}
