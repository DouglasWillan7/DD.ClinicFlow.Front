import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { blobToDataUrl } from "./photoImage";

export const patientPhotoPath = (patientId: string) => `/patients/${patientId}/photo`;
export const ownPhotoPath = "/users/me/photo";
export const memberPhotoPath = (clinicId: string, userClinicId: string) =>
  `/clinics/${clinicId}/members/${userClinicId}/photo`;

/**
 * `version` é o `photoUpdatedAtUtc` do cadastro: faz parte da chave para a foto trocada não
 * reaproveitar a anterior.
 */
export const photoQueryKey = (path: string, version: string) => ["photo", path, version] as const;

/**
 * Foto de identificação servida pela API. Ela exige o token da sessão, então não pode ir direto
 * no `src` de uma imagem: é baixada, guardada no cache de consultas (que é esvaziado ao sair ou
 * trocar de clínica) e entregue como URL de dados. Nula sem foto, enquanto carrega e se falhar:
 * nos três casos a tela mostra as iniciais.
 */
export function usePhoto(path: string | null, version: string | null | undefined): string | null {
  const { requestBlob } = useAuth();
  const enabled = Boolean(path && version);
  const query = useQuery({
    queryKey: ["photo", path, version],
    queryFn: async () => blobToDataUrl(await requestBlob(path as string)),
    enabled,
    staleTime: Infinity,
    retry: false,
  });
  return enabled ? (query.data ?? null) : null;
}

/** Envia a foto já recortada; devolve a versão que a API gravou. */
export async function uploadPhoto(
  request: <T>(path: string, init?: RequestInit) => Promise<T>,
  path: string,
  photo: Blob,
): Promise<string> {
  const form = new FormData();
  form.append("file", photo, "foto.jpg");
  const saved = await request<{ photoUpdatedAtUtc: string }>(path, { method: "PUT", body: form });
  return saved.photoUpdatedAtUtc;
}
