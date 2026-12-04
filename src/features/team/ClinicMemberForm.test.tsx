import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { ClinicMember } from "../../api/types";
import { ClinicMemberForm, type MemberPlansSource } from "./ClinicMemberForm";
import { medicalPracticeAreas } from "./practiceAreas";

const planCatalog = [
  { id: "plan-unimed", name: "Unimed" },
  { id: "plan-amil", name: "Amil" },
  { id: "plan-bradesco", name: "Bradesco Saúde" },
];

/** A clínica aceita Unimed e Amil; só Unimed é padrão. Bradesco fica fora do teto. */
function plansSource(): MemberPlansSource {
  return {
    status: "ready",
    catalog: planCatalog,
    clinic: { accepted: ["plan-unimed", "plan-amil"], defaults: ["plan-unimed"] },
  };
}

/** Preenche o cadastro de um médico até a duração; a semana e os convênios ficam com o teste. */
async function fillNewDoctor(user: ReturnType<typeof userEvent.setup>, duration = "30") {
  await user.type(screen.getByLabelText("Nome completo"), "Rui Antunes");
  await user.type(screen.getByLabelText("Documento"), "12345678901");
  await user.type(screen.getByLabelText("E-mail na clínica"), "rui@centro.test");
  await user.type(screen.getByLabelText("Telefone"), "11999998888");
  await user.click(screen.getByRole("radio", { name: /Médico/ }));
  await user.selectOptions(screen.getByLabelText("Duração padrão da consulta"), duration);
}

const doctor: ClinicMember = {
  userClinicId: "membership-doctor",
  userId: "user-doctor",
  clinicId: "clinic-1",
  displayName: "Dra. Helena Martins",
  documentCountryCode: "BR",
  documentType: "CPF",
  document: "52998224725",
  documentMasked: "***.982.247-**",
  status: "Active",
  role: "Doctor",
  isAdmin: true,
  isOwner: false,
  email: "helena@centro.test",
  phone: "+5511999998888",
  emailConfirmedAtUtc: "2026-08-20T10:00:00Z",
  phoneConfirmedAtUtc: null,
  doctorProfile: {
    professionalAuthority: "CRM",
    professionalRegistrationNumber: "12345",
    professionalRegistrationRegion: "SP",
    professionalRegistrationCountryCode: "BR",
    specialty: "Gastroenterologia",
    rqe: "54321",
    practiceAreas: "Endoscopia",
    bio: "Atendimento clínico e cirúrgico.",
    defaultAppointmentDurationMinutes: 30,
  },
  defaultAppointmentDurationSource: "Configured",
  sessionVersion: 2,
  createdAtUtc: "2026-08-01T10:00:00Z",
  updatedAtUtc: "2026-08-20T10:00:00Z",
};

test("documento do novo integrante ganha a máscara de CPF e a perde em outro tipo ou país", async () => {
  const user = userEvent.setup();
  render(
    <ClinicMemberForm mode="create" pending={false} onCancel={vi.fn()} onSubmit={vi.fn()} />,
  );
  const document = screen.getByLabelText("Documento");

  await user.type(document, "1234567890199");
  // Dígitos além do décimo primeiro não entram.
  expect(document).toHaveValue("123.456.789-01");

  await user.selectOptions(screen.getByLabelText("Tipo de documento"), "PASSPORT");
  await user.clear(document);
  await user.type(document, "FX123456789");
  expect(document).toHaveValue("FX123456789");

  // Voltar para CPF refaz a máscara sobre o que está no campo.
  await user.selectOptions(screen.getByLabelText("Tipo de documento"), "CPF");
  expect(document).toHaveValue("123.456.789");

  await user.selectOptions(screen.getByLabelText("País do documento"), "PT");
  await user.clear(document);
  await user.type(document, "123456789");
  expect(document).toHaveValue("123456789");
});

test("cria um vínculo com papel único, administração independente e telefone canônico", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm
      mode="create"
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );

  expect(screen.getByRole("radio", { name: /Enfermagem/ })).toBeEnabled();
  expect(screen.queryByRole("checkbox", { name: /Médico/ })).not.toBeInTheDocument();

  await user.type(screen.getByLabelText("Nome completo"), "Joana Ribeiro");
  await user.type(screen.getByLabelText("Documento"), "12345678901");
  await user.type(screen.getByLabelText("E-mail na clínica"), "joana@centro.test");
  await user.type(screen.getByLabelText("Telefone"), "11999998888");
  await user.click(screen.getByRole("radio", { name: /Enfermagem/ }));
  await user.click(screen.getByRole("checkbox", { name: /Administrador da clínica/ }));
  await user.click(screen.getByRole("button", { name: "Adicionar integrante" }));

  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0][0]).toMatchObject({
    documentCountryCode: "BR",
    documentType: "CPF",
    document: "12345678901",
    name: "Joana Ribeiro",
    email: "joana@centro.test",
    phone: "+5511999998888",
    role: "Nurse",
    isAdmin: true,
    doctorProfile: null,
  });
  expect(onSubmit.mock.calls[0][0]).not.toHaveProperty("roles");
});

test("confirma antes de remover os dados médicos ao trocar o papel", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm
      mode="edit"
      member={doctor}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );

  expect(screen.getByLabelText("Especialidade")).toHaveValue("Gastroenterologia");
  await user.click(screen.getByRole("radio", { name: /Secretaria/ }));

  const confirmation = screen.getByRole("alertdialog", {
    name: "Remover dados médicos?",
  });
  expect(within(confirmation).getByText(/serão removidos deste vínculo/i)).toBeVisible();
  expect(screen.getByLabelText("Especialidade")).toBeVisible();

  await user.click(within(confirmation).getByRole("button", { name: "Manter como médico" }));
  expect(screen.getByRole("radio", { name: /Médico/ })).toBeChecked();

  await user.click(screen.getByRole("radio", { name: /Enfermagem/ }));
  await user.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Alterar e remover",
    }),
  );
  expect(screen.queryByLabelText("Especialidade")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));

  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0][0]).toMatchObject({
    role: "Nurse",
    doctorProfile: null,
  });
});

test("valida contato, duração médica e preserva a administração fora da hierarquia", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm
      mode="create"
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );

  await user.click(screen.getByRole("radio", { name: /Médico/ }));
  await user.click(screen.getByRole("checkbox", { name: /Administrador da clínica/ }));
  await user.click(screen.getByRole("button", { name: "Adicionar integrante" }));

  expect(await screen.findByText("Informe o nome completo.")).toBeVisible();
  expect(screen.getByText("Informe um CPF com 11 dígitos.")).toBeVisible();
  expect(screen.getByText("Informe um e-mail válido.")).toBeVisible();
  expect(screen.getByText("Informe o telefone com DDI e número.")).toBeVisible();
  expect(screen.getByText("Informe a duração padrão da consulta.")).toBeVisible();
  expect(screen.getByRole("checkbox", { name: /Administrador da clínica/ })).toBeChecked();
  expect(onSubmit).not.toHaveBeenCalled();
});

test("no cadastro, envia a semana só quando ela muda e barra período menor que a duração", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm
      mode="create"
      timeZone="America/Sao_Paulo"
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );
  await fillNewDoctor(user, "60");
  expect(screen.getByRole("heading", { name: "Disponibilidade de atendimento" })).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Adicionar integrante" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0][1]).toBeUndefined();

  // O período padrão de 08:00 a 12:00 comporta 60 minutos; 08:00 a 08:45 não.
  await user.click(screen.getByRole("checkbox", { name: /Segunda-feira/ }));
  await user.clear(screen.getByLabelText("Segunda-feira, período 1, fim"));
  await user.type(screen.getByLabelText("Segunda-feira, período 1, fim"), "08:45");
  await user.click(screen.getByRole("button", { name: "Adicionar integrante" }));
  expect(
    await screen.findByText("Em Segunda-feira, cada período deve ter ao menos 60 minutos."),
  ).toBeVisible();
  expect(onSubmit).toHaveBeenCalledOnce();

  await user.clear(screen.getByLabelText("Segunda-feira, período 1, fim"));
  await user.type(screen.getByLabelText("Segunda-feira, período 1, fim"), "12:00");
  await user.click(screen.getByRole("button", { name: "Adicionar integrante" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
  expect(onSubmit.mock.calls[1][1]).toEqual({
    defaultAppointmentDurationMinutes: 60,
    intervals: [{ dayOfWeek: "Monday", startLocal: "08:00", endLocal: "12:00" }],
  });
});

test("na edição do médico, semana, convênios e duração ficam nas abas do perfil", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm
      mode="edit"
      member={doctor}
      plans={plansSource()}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );

  expect(screen.getByRole("heading", { name: "Perfil médico nesta clínica" })).toBeVisible();
  expect(
    screen.queryByRole("heading", { name: "Disponibilidade de atendimento" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Convênios" })).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Duração padrão da consulta")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  // Só o vínculo vai, com a duração que já estava gravada.
  expect(onSubmit.mock.calls[0]).toHaveLength(1);
  expect(onSubmit.mock.calls[0][0]).toMatchObject({
    role: "Doctor",
    doctorProfile: { defaultAppointmentDurationMinutes: 30 },
  });
});

test("promover a médico pede a duração no perfil médico, sem a semana", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm
      mode="edit"
      member={{
        ...doctor,
        role: "Nurse",
        doctorProfile: null,
        defaultAppointmentDurationSource: null,
      }}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );

  expect(screen.queryByLabelText("Duração padrão da consulta")).not.toBeInTheDocument();
  await user.click(screen.getByRole("radio", { name: /Médico/ }));
  expect(screen.getByLabelText("Duração padrão da consulta")).toHaveAccessibleDescription(
    "Os horários de atendimento ficam na aba Disponibilidade, depois de salvar.",
  );
  expect(screen.queryByRole("checkbox", { name: /Segunda-feira/ })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));
  expect(await screen.findByText("Informe a duração padrão da consulta.")).toBeVisible();
  expect(onSubmit).not.toHaveBeenCalled();

  await user.selectOptions(screen.getByLabelText("Duração padrão da consulta"), "40");
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0]).toHaveLength(1);
  expect(onSubmit.mock.calls[0][0]).toMatchObject({
    role: "Doctor",
    doctorProfile: { defaultAppointmentDurationMinutes: 40 },
  });
});

test("remover os dados médicos e voltar a médico pede a duração de novo", async () => {
  const user = userEvent.setup();
  render(
    <ClinicMemberForm
      mode="edit"
      member={doctor}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={vi.fn()}
    />,
  );

  await user.click(screen.getByRole("radio", { name: /Secretaria/ }));
  await user.click(screen.getByRole("button", { name: "Alterar e remover" }));
  await user.click(screen.getByRole("radio", { name: /Médico/ }));

  // A duração gravada foi removida com os dados médicos: sem o campo, não haveria como salvar.
  expect(screen.getByLabelText("Duração padrão da consulta")).toHaveValue("");
});

test("no cadastro, o médico parte do padrão da clínica e só envia os convênios quando eles mudam", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm
      mode="create"
      plans={plansSource()}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );
  await fillNewDoctor(user);

  expect(screen.getByRole("heading", { name: "Convênios" })).toBeVisible();
  expect(screen.getByRole("radio", { name: /Padrão da clínica/ })).toBeChecked();
  const group = screen.getByRole("group", {
    name: "Convênios atendidos por este médico",
  });
  // No padrão a lista vem da clínica e fica travada; o que a clínica não aceita nem aparece.
  expect(group).toBeDisabled();
  expect(within(group).getByRole("checkbox", { name: "Unimed" })).toBeChecked();
  expect(within(group).getByRole("checkbox", { name: "Amil" })).not.toBeChecked();
  expect(within(group).queryByRole("checkbox", { name: "Bradesco Saúde" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Adicionar integrante" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0][2]).toBeUndefined();

  await user.click(screen.getByRole("radio", { name: /Personalizado/ }));
  await user.click(screen.getByRole("checkbox", { name: "Amil" }));
  await user.click(screen.getByRole("button", { name: "Adicionar integrante" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
  expect(onSubmit.mock.calls[1][2]).toEqual({
    mode: "Custom",
    planIds: ["plan-unimed", "plan-amil"],
  });
});

test("convênios só aparecem para o papel de médico e o cadastro avisa quando passam a valer", async () => {
  const user = userEvent.setup();
  render(
    <ClinicMemberForm
      mode="create"
      plans={plansSource()}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={vi.fn()}
    />,
  );

  expect(screen.queryByRole("heading", { name: "Convênios" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("radio", { name: /Médico/ }));
  expect(screen.getByRole("heading", { name: "Convênios" })).toBeVisible();
  expect(screen.getByRole("radio", { name: /Padrão da clínica/ })).toBeChecked();
  // A explicação da seção fica num balão ao lado do título, não mais em texto fixo.
  expect(screen.getByRole("button", { name: "Sobre Convênios" })).toHaveAccessibleDescription(
    /Os convênios passam a ser oferecidos na agenda quando o convite for aceito\./,
  );
});

test("falha ao carregar os convênios não impede cadastrar o médico", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const retry = vi.fn();
  render(
    <ClinicMemberForm
      mode="create"
      plans={{ status: "error", retry }}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );
  await fillNewDoctor(user);

  expect(screen.getByRole("alert")).toHaveTextContent(
    /Não foi possível carregar os convênios/,
  );
  await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(retry).toHaveBeenCalledOnce();

  await user.click(screen.getByRole("button", { name: "Adicionar integrante" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0][2]).toBeUndefined();
});

test("especialidade sai da lista do CFM e a gravada fora dela aparece até ser trocada", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const legacy: ClinicMember = {
    ...doctor,
    doctorProfile: { ...doctor.doctorProfile!, specialty: "Hepatologia" },
  };
  render(
    <ClinicMemberForm
      mode="edit"
      member={legacy}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );

  const specialty = screen.getByLabelText("Especialidade");
  expect(specialty).toHaveValue("Hepatologia");
  expect(within(specialty).getByRole("option", { name: "Sem especialidade" })).toBeInTheDocument();
  expect(within(specialty).getAllByRole("option")).toHaveLength(57);

  await user.selectOptions(specialty, "Gastroenterologia");
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));

  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0][0].doctorProfile).toMatchObject({
    specialty: "Gastroenterologia",
  });
});

test("registro do Brasil escolhe a UF em lista; outro país volta ao texto livre", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm
      mode="edit"
      member={doctor}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );

  const region = screen.getByLabelText("Região do registro");
  expect(region.tagName).toBe("SELECT");
  expect(region).toHaveValue("SP");
  expect(within(region).getAllByRole("option")).toHaveLength(28);
  expect(within(region).getByRole("option", { name: "RJ - Rio de Janeiro" })).toBeInTheDocument();
  await user.selectOptions(region, "RJ");

  const country = screen.getByLabelText("País do registro");
  await user.clear(country);
  await user.type(country, "PT");
  const freeText = screen.getByLabelText("Região do registro");
  expect(freeText.tagName).toBe("INPUT");
  expect(freeText).toHaveValue("RJ");
  await user.clear(freeText);
  await user.type(freeText, "Lisboa");

  // De volta ao Brasil, o texto que não é sigla sai: a lista não teria como mostrá-lo.
  await user.clear(country);
  await user.type(country, "br");
  const list = screen.getByLabelText("Região do registro");
  expect(list.tagName).toBe("SELECT");
  expect(list).toHaveValue("");
  await user.selectOptions(list, "MG");
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));

  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0][0].doctorProfile).toMatchObject({
    professionalRegistrationRegion: "MG",
    professionalRegistrationCountryCode: "br",
  });
});

test("região gravada que não é UF continua na lista e é salva sem mudança", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm
      mode="edit"
      member={{
        ...doctor,
        doctorProfile: { ...doctor.doctorProfile!, professionalRegistrationRegion: "SAO PAULO" },
      }}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );

  const region = screen.getByLabelText("Região do registro");
  expect(region).toHaveValue("SAO PAULO");
  expect(within(region).getAllByRole("option")).toHaveLength(29);

  await user.type(screen.getByLabelText("Número do registro"), "6");
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0][0].doctorProfile).toMatchObject({
    professionalRegistrationNumber: "123456",
    professionalRegistrationRegion: "SAO PAULO",
  });
});

test("RQE do médico aceita só números, vai no perfil do vínculo e exige a especialidade", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm
      mode="edit"
      member={doctor}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );

  const rqe = screen.getByLabelText("RQE");
  expect(rqe).toHaveValue("54321");
  await user.clear(rqe);
  await user.type(rqe, "RQE nº 98.765");
  expect(rqe).toHaveValue("98765");

  await user.selectOptions(screen.getByLabelText("Especialidade"), "");
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));
  expect(await screen.findByText("Selecione a especialidade a que o RQE se refere.")).toBeVisible();
  expect(onSubmit).not.toHaveBeenCalled();

  await user.selectOptions(screen.getByLabelText("Especialidade"), "Gastroenterologia");
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0][0].doctorProfile).toMatchObject({
    specialty: "Gastroenterologia",
    rqe: "98765",
  });

  await user.clear(rqe);
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
  expect(onSubmit.mock.calls[1][0].doctorProfile).toMatchObject({ rqe: null });
});

test("áreas de atuação saem da lista do CFM e o texto livre antigo continua até ser removido", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm
      mode="edit"
      member={doctor}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );

  const chosen = screen.getByRole("list", { name: "Áreas de atuação escolhidas" });
  expect(within(chosen).getByText("Endoscopia")).toBeVisible();
  const picker = screen.getByLabelText("Áreas de atuação");
  expect(within(picker).getAllByRole("option")).toHaveLength(65);
  expect(screen.getByRole("button", { name: "Adicionar" })).toBeDisabled();

  await user.selectOptions(picker, "Hepatologia");
  await user.click(screen.getByRole("button", { name: "Adicionar" }));
  expect(within(chosen).getByText("Hepatologia")).toBeVisible();
  expect(within(picker).queryByRole("option", { name: "Hepatologia" })).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Hepatologia adicionada.");

  await user.click(screen.getByRole("button", { name: "Remover Endoscopia" }));
  expect(picker).toHaveFocus();

  // Escolhida e não adicionada: sair do select já adiciona, para não se perder ao salvar.
  await user.selectOptions(picker, "Medicina do sono");
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));

  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0][0].doctorProfile).toMatchObject({
    practiceAreas: "Hepatologia, Medicina do sono",
  });
});

test("áreas de atuação acima de 500 caracteres pedem para remover alguma", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const stored: string[] = [];
  for (const area of medicalPracticeAreas) {
    if ([...stored, area].join(", ").length > 480) break;
    stored.push(area);
  }
  render(
    <ClinicMemberForm
      mode="edit"
      member={{
        ...doctor,
        doctorProfile: { ...doctor.doctorProfile!, practiceAreas: stored.join(", ") },
      }}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={onSubmit}
    />,
  );

  const picker = screen.getByLabelText("Áreas de atuação");
  await user.selectOptions(picker, "Estimulação cardíaca eletrônica implantável");
  await user.click(screen.getByRole("button", { name: "Adicionar" }));
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));

  expect(
    await screen.findByText("As áreas de atuação passam do limite de 500 caracteres. Remova alguma."),
  ).toBeVisible();
  expect(picker).toHaveAttribute("aria-invalid", "true");
  expect(onSubmit).not.toHaveBeenCalled();
});

test("na edição, a identificação do cadastro aparece para leitura, com o documento inteiro", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ClinicMemberForm mode="edit" member={doctor} pending={false} onCancel={vi.fn()} onSubmit={onSubmit} />,
  );

  const identity = screen.getByRole("region", { name: "Identificação" });
  const name = within(identity).getByLabelText("Nome completo");
  const document = within(identity).getByLabelText("Documento");
  expect(name).toHaveValue("Dra. Helena Martins");
  expect(within(identity).getByLabelText("País do documento")).toHaveValue("Brasil");
  expect(within(identity).getByLabelText("Tipo de documento")).toHaveValue("CPF");
  // Inteiro e no formato do CPF, sem nenhuma parte escondida.
  expect(document).toHaveValue("529.982.247-25");
  expect(within(identity).queryByText(/aparece só em parte/)).not.toBeInTheDocument();
  for (const field of within(identity).getAllByRole("textbox")) {
    expect(field).toHaveAttribute("readonly");
  }

  // Ler a identificação não altera o vínculo: o que é salvo continua sem nome e sem documento.
  await user.type(name, "x");
  expect(name).toHaveValue("Dra. Helena Martins");
  await user.click(screen.getByRole("button", { name: "Salvar vínculo" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect(onSubmit.mock.calls[0][0]).not.toHaveProperty("name");
  expect(onSubmit.mock.calls[0][0]).not.toHaveProperty("document");
});

test("na edição, documento de outro país mostra o país e o tipo por extenso", () => {
  render(
    <ClinicMemberForm
      mode="edit"
      member={{
        ...doctor,
        documentCountryCode: "UY",
        documentType: "CI",
        document: "1.234.567-8",
        documentMasked: "*******67-8",
      }}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={vi.fn()}
    />,
  );

  expect(screen.getByLabelText("País do documento")).toHaveValue("Uruguai");
  expect(screen.getByLabelText("Tipo de documento")).toHaveValue("Cédula de identidade");
  // Só o CPF tem formato fixo: os demais aparecem como foram cadastrados.
  expect(screen.getByLabelText("Documento")).toHaveValue("1.234.567-8");
});

test("na edição, uma API que ainda só manda o documento mascarado mostra o mascarado e diz por quê", () => {
  render(
    <ClinicMemberForm
      mode="edit"
      member={{ ...doctor, document: undefined }}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={vi.fn()}
    />,
  );

  expect(screen.getByLabelText("Documento")).toHaveValue("***.982.247-**");
  // A dica do campo é um balão ao lado do rótulo; o campo continua descrito por ela.
  expect(screen.getByLabelText("Documento")).toHaveAccessibleDescription(/aparece só em parte/);
});

test("na edição, sem o documento na resposta da API a identificação mostra só o nome", () => {
  render(
    <ClinicMemberForm
      mode="edit"
      member={{
        ...doctor,
        documentCountryCode: undefined,
        documentType: undefined,
        document: undefined,
        documentMasked: undefined,
      }}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={vi.fn()}
    />,
  );

  expect(screen.getByLabelText("Nome completo")).toHaveValue("Dra. Helena Martins");
  expect(screen.queryByLabelText("Documento")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("País do documento")).not.toBeInTheDocument();
});

test("no cadastro o resumo acompanha o que é digitado e lista o que falta preencher", async () => {
  const user = userEvent.setup();
  render(
    <ClinicMemberForm
      mode="create"
      plans={plansSource()}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={vi.fn()}
    />,
  );
  const summary = within(screen.getByRole("region", { name: "Resumo" }));

  // Vazio: o nome ainda é o da tela e os obrigatórios estão todos pendentes.
  expect(summary.getByText("Novo integrante")).toBeVisible();
  expect(
    within(summary.getByRole("list", { name: "Falta preencher" }))
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["Nome completo", "Documento", "E-mail na clínica", "Telefone"]);

  await fillNewDoctor(user);
  await user.type(screen.getByLabelText("Conselho profissional"), "CRM");
  await user.type(screen.getByLabelText("Número do registro"), "654321");
  await user.click(screen.getByRole("checkbox", { name: /Quarta-feira/ }));

  expect(summary.getByText("Rui Antunes")).toBeVisible();
  expect(summary.getByText("Médico")).toBeVisible();
  expect(summary.getByText("CRM 654321")).toBeVisible();
  expect(summary.getByText("rui@centro.test")).toBeVisible();
  // A semana e os convênios que seguem com o cadastro do médico.
  expect(summary.getByText("Quarta-feira")).toBeVisible();
  expect(summary.getByText("08:00–12:00")).toBeVisible();
  expect(summary.getByText("Padrão da clínica")).toBeVisible();
  expect(summary.queryByRole("list", { name: "Falta preencher" })).not.toBeInTheDocument();
  expect(summary.getByText("Os campos obrigatórios estão preenchidos.")).toBeVisible();
  // As ações ficam junto do resumo.
  expect(
    within(screen.getByRole("complementary", { name: "Resumo e ações" })).getByRole("button", {
      name: "Adicionar integrante",
    }),
  ).toBeVisible();
});

test("na edição o resumo mostra o vínculo e os campos alterados que ainda não foram salvos", async () => {
  const user = userEvent.setup();
  render(
    <ClinicMemberForm
      mode="edit"
      member={doctor}
      pending={false}
      onCancel={vi.fn()}
      onSubmit={vi.fn()}
    />,
  );
  const summary = within(screen.getByRole("region", { name: "Resumo" }));

  expect(summary.getByText("Dra. Helena Martins")).toBeVisible();
  expect(summary.getByText("Administração")).toBeVisible();
  expect(summary.getByText("CRM 12345 · SP")).toBeVisible();
  expect(summary.getByText("Gastroenterologia")).toBeVisible();
  expect(summary.getByText("Nenhuma alteração neste vínculo.")).toBeVisible();
  // Na edição a semana e os convênios têm aba própria: não entram no resumo.
  expect(summary.queryByText("Semana")).not.toBeInTheDocument();

  await user.clear(screen.getByLabelText("Número do registro"));
  await user.type(screen.getByLabelText("Número do registro"), "999");
  await user.click(screen.getByRole("checkbox", { name: /Administrador da clínica/ }));

  expect(summary.getByText("CRM 999 · SP")).toBeVisible();
  // O selo de administração some; "Administração" fica só como campo alterado, na lista.
  expect(summary.getAllByText("Administração")).toHaveLength(1);
  expect(
    within(summary.getByRole("list", { name: "Alterações não salvas" }))
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["Administração", "Número do registro"]);
});
