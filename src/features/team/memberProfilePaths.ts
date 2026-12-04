import type { ClinicMember } from "../../api/types";

// Rotas do perfil de um integrante em Equipe. Cada aba é uma rota, como as seções do
// paciente: o link é compartilhável e o Voltar do navegador volta à aba anterior.
export const teamPath = "/app/equipe";

/**
 * `overview` é a visão geral de leitura, a primeira tela do perfil; `membership` é a edição do
 * vínculo, em tela própria, como "Editar cadastro" do paciente.
 */
export type MemberProfileSection = "overview" | "membership" | "availability" | "plans";

/**
 * Disponibilidade e Convênios pertencem ao vínculo de médico; os demais papéis só têm
 * a visão geral e ficam sem barra de abas.
 */
export function hasDoctorSections(member: ClinicMember) {
  return member.role === "Doctor";
}

const sectionSegments: Record<MemberProfileSection, string> = {
  overview: "",
  membership: "/editar",
  availability: "/disponibilidade",
  plans: "/convenios",
};

export const memberProfileSectionLabels: Record<MemberProfileSection, string> = {
  overview: "Visão geral",
  membership: "Editar vínculo",
  availability: "Disponibilidade",
  plans: "Convênios",
};

export function memberProfilePath(
  userClinicId: string,
  section: MemberProfileSection = "overview",
) {
  return `${teamPath}/${encodeURIComponent(userClinicId)}${sectionSegments[section]}`;
}

// /app/equipe/novo é o cadastro, não o perfil de um vínculo chamado "novo".
const memberProfilePattern =
  /^\/app\/equipe\/(?!novo(?:\/|$))([^/]+)(?:\/(editar|disponibilidade|convenios))?$/i;

export function parseMemberProfilePath(
  pathname: string,
): { userClinicId: string; section: MemberProfileSection } | undefined {
  const match = pathname.match(memberProfilePattern);
  if (!match) return undefined;
  let userClinicId: string;
  try {
    userClinicId = decodeURIComponent(match[1]);
  } catch {
    return undefined;
  }
  const segment = match[2]?.toLowerCase();
  return {
    userClinicId,
    section:
      segment === "disponibilidade"
        ? "availability"
        : segment === "convenios"
          ? "plans"
          : segment === "editar"
            ? "membership"
            : "overview",
  };
}
