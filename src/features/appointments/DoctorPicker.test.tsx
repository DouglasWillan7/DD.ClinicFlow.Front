import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Member } from "../../api/types";
import { DoctorPicker } from "./DoctorPicker";

const members: Member[] = [
  {
    userClinicId: "uc-d-1",
    userId: "d-1",
    displayName: "Dra. Helena Costa",
    role: "Doctor",
    isAdmin: false,
    specialty: "Cardiologia",
    defaultAppointmentDurationMinutes: 30,
  },
  {
    userClinicId: "uc-d-2",
    userId: "d-2",
    displayName: "Dr. João Ávila",
    role: "Doctor",
    isAdmin: true,
    specialty: "Neurologia",
    defaultAppointmentDurationMinutes: 30,
  },
  {
    userClinicId: "uc-s-1",
    userId: "s-1",
    displayName: "Secretaria",
    role: "Secretary",
    isAdmin: false,
    specialty: "Cardiologia",
    defaultAppointmentDurationMinutes: null,
  },
];

function renderPicker(overrides: Partial<React.ComponentProps<typeof DoctorPicker>> = {}) {
  const props: React.ComponentProps<typeof DoctorPicker> = {
    members,
    doctorId: "d-1",
    search: "",
    onDoctorChange: vi.fn(),
    onSearchChange: vi.fn(),
    ...overrides,
  };
  return { ...render(<DoctorPicker {...props} />), props };
}

describe("DoctorPicker", () => {
  test("fechado mostra só o médico escolhido, sem passo de especialidade", () => {
    renderPicker();

    expect(screen.getByRole("group", { name: "Médico" })).toBeVisible();
    expect(
      screen.queryByRole("group", { name: "Especialidade" }),
    ).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", {
      name: /^Médico Dra\. Helena Costa/,
    });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    // A especialidade continua visível como informação do médico escolhido.
    expect(within(trigger).getByText("Cardiologia")).toBeVisible();
    expect(
      screen.queryByRole("group", { name: "Médicos disponíveis" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  test("sem médico escolhido convida a selecionar", () => {
    renderPicker({ doctorId: null });

    expect(
      screen.getByRole("button", { name: "Médico Selecionar médico" }),
    ).toBeVisible();
  });

  test("aberto expõe o selecionado por pressed e texto e leva o foco à busca", async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.click(screen.getByRole("button", { name: /^Médico/ }));

    expect(screen.getByRole("button", { name: /^Médico/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByRole("searchbox", { name: "Buscar médico" })).toHaveFocus();
    const list = screen.getByRole("group", { name: "Médicos disponíveis" });
    const doctor = within(list).getByRole("button", {
      name: /Dra\. Helena Costa.*selecionada/i,
      pressed: true,
    });
    expect(within(doctor).getByText("Selecionada")).toBeVisible();
    expect(within(doctor).getByText("Cardiologia")).toBeVisible();
    expect(within(list).queryByText("Secretaria")).not.toBeInTheDocument();
  });

  test("comunica busca e escolha pelos callbacks e fecha ao escolher", async () => {
    const user = userEvent.setup();
    const { props } = renderPicker({ doctorId: null });

    await user.click(screen.getByRole("button", { name: /^Médico/ }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Buscar médico" }),
      { target: { value: "joao" } },
    );
    expect(props.onSearchChange).toHaveBeenCalledWith("joao");

    await user.click(screen.getByRole("button", { name: /Dr\. João Ávila/ }));

    expect(props.onDoctorChange).toHaveBeenCalledWith(members[1]);
    // Fechar descarta a busca e devolve o foco ao botão da lista.
    expect(props.onSearchChange).toHaveBeenLastCalledWith("");
    expect(
      screen.queryByRole("group", { name: "Médicos disponíveis" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Médico/ })).toHaveFocus();
  });

  test("fecha por Esc e por clique fora", async () => {
    const user = userEvent.setup();
    renderPicker();
    const trigger = screen.getByRole("button", { name: /^Médico/ });

    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await user.click(document.body);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  test("orienta quando a busca não encontra médico", async () => {
    const user = userEvent.setup();
    renderPicker({ search: "pediatria" });

    await user.click(screen.getByRole("button", { name: /^Médico/ }));

    expect(screen.getByRole("status")).toHaveTextContent(
      "Nenhum médico encontrado para estes filtros.",
    );
  });

  test("médico na própria agenda vê só a própria linha, sem lista", () => {
    renderPicker({ members: [members[0]], searchable: false });

    const panel = screen.getByRole("group", { name: "Médico" });
    expect(within(panel).getByText("Dra. Helena Costa")).toBeVisible();
    expect(within(panel).queryByRole("button")).not.toBeInTheDocument();
  });
});
