import {
  awaitsAttendance,
  canOpenClinicalAppointment,
  canStartAppointment,
  isAppointmentCompleted,
  appointmentStatusLabel,
  appointmentStatusLabels,
  appointmentStatusTone,
  hasConfirmedAttendance,
} from "./appointmentStatus";

describe("appointment status", () => {
  it("traduz estados internos para linguagem operacional", () => {
    expect(appointmentStatusLabels.NoShow).toBe("Não compareceu");
  });

  it("mantém estados que exigem atenção no mesmo tom semântico", () => {
    expect(appointmentStatusTone("Cancelled")).toBe("attention");
    expect(appointmentStatusTone("Confirmed")).toBe("success");
  });

  it("traduz todos os estados canônicos do lifecycle v2", () => {
    expect(appointmentStatusLabels.Confirmed).toBe("Confirmada");
    expect(appointmentStatusLabels.InProgress).toBe("Em atendimento");
    expect(appointmentStatusLabels.Completed).toBe("Realizada");
    expect(appointmentStatusLabels.Cancelled).toBe("Cancelada");
  });

  it("diz que o paciente confirmou a presença só na consulta confirmada", () => {
    const answered = "2026-12-10T13:05:00Z";

    expect(
      appointmentStatusLabel({ status: "Confirmed", attendanceConfirmedAtUtc: answered }),
    ).toBe("Presença confirmada");
    expect(
      appointmentStatusLabel({ status: "Confirmed", attendanceConfirmedAtUtc: null }),
    ).toBe("Confirmada");
    expect(appointmentStatusLabel({ status: "Confirmed" })).toBe("Confirmada");
    // Cancelada depois de confirmar: o que a equipe precisa ler é o cancelamento.
    expect(
      appointmentStatusLabel({ status: "Cancelled", attendanceConfirmedAtUtc: answered }),
    ).toBe("Cancelada");
    expect(
      hasConfirmedAttendance({
        status: "InProgress",
        attendanceConfirmedAtUtc: answered,
      }),
    ).toBe(false);
  });

  it("só abre o atendimento de consulta que não foi cancelada", () => {
    expect(canOpenClinicalAppointment("Cancelled")).toBe(false);
    expect(canOpenClinicalAppointment("NoShow")).toBe(false);
    expect(canOpenClinicalAppointment("Confirmed")).toBe(true);
    expect(canOpenClinicalAppointment("InProgress")).toBe(true);
    expect(canOpenClinicalAppointment("Completed")).toBe(true);
    expect(canStartAppointment("Confirmed")).toBe(true);
    expect(canStartAppointment("InProgress")).toBe(false);
    expect(isAppointmentCompleted("Completed")).toBe(true);
  });

  it("a presença só fica a confirmar em consulta por vir e sem resposta", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const upcoming = { status: "Confirmed", startUtc: "2026-12-11T12:00:00Z" } as const;

    expect(awaitsAttendance(upcoming, now)).toBe(true);
    expect(
      awaitsAttendance({ ...upcoming, attendanceConfirmedAtUtc: "2026-12-10T11:00:00Z" }, now),
    ).toBe(false);
    expect(awaitsAttendance({ ...upcoming, startUtc: "2026-12-10T11:00:00Z" }, now)).toBe(false);
    expect(awaitsAttendance({ ...upcoming, status: "Cancelled" }, now)).toBe(false);
  });
});
