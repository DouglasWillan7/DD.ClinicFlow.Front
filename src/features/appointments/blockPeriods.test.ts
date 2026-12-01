import type {
  Appointment,
  DoctorScheduleBlock,
  DoctorScheduleInterval,
} from "../../api/types";
import {
  buildBlockPeriodOptions,
  countOpenAppointmentsInRange,
  countOpenAppointmentsOnDates,
  firstBlockableDate,
  formatBlockPeriod,
  listDatesInRange,
  nextDateOnly,
  planBlockRange,
  validateBlockRange,
  validateCustomRange,
} from "./blockPeriods";

// 2099-08-10 é segunda-feira.
const monday = "2099-08-10";

function interval(
  startLocal: string,
  endLocal: string,
  dayOfWeek: DoctorScheduleInterval["dayOfWeek"] = "Monday",
): DoctorScheduleInterval {
  return { id: `${dayOfWeek}-${startLocal}`, dayOfWeek, startLocal, endLocal };
}

function block(overrides: Partial<DoctorScheduleBlock> = {}): DoctorScheduleBlock {
  return { id: "block", date: monday, startLocal: null, endLocal: null, reason: null, ...overrides };
}

const split = [interval("08:00:00", "12:00:00"), interval("14:00:00", "18:00:00")];

describe("buildBlockPeriodOptions", () => {
  test("oferece manhã e tarde com o horário da grade do médico naquele dia", () => {
    const options = buildBlockPeriodOptions({ date: monday, intervals: split, blocks: [] });

    expect(options.map(({ value, hint, range, disabled }) => ({ value, hint, range, disabled }))).toEqual([
      { value: "fullDay", hint: "Todos os horários", range: null, disabled: false },
      { value: "morning", hint: "08:00–12:00", range: { start: "08:00", end: "12:00" }, disabled: false },
      { value: "afternoon", hint: "14:00–18:00", range: { start: "14:00", end: "18:00" }, disabled: false },
      { value: "custom", hint: "Escolha início e fim", range: null, disabled: false },
    ]);
  });

  test("corta ao meio-dia um expediente corrido", () => {
    const options = buildBlockPeriodOptions({
      date: monday,
      intervals: [interval("07:00:00", "19:00:00")],
      blocks: [],
    });

    expect(options.find((option) => option.value === "morning")?.range).toEqual({ start: "07:00", end: "12:00" });
    expect(options.find((option) => option.value === "afternoon")?.range).toEqual({ start: "12:00", end: "19:00" });
  });

  test("só mostra o turno em que o médico atende e ignora a grade de outros dias", () => {
    const options = buildBlockPeriodOptions({
      date: monday,
      intervals: [interval("13:00:00", "17:00:00"), interval("08:00:00", "12:00:00", "Tuesday")],
      blocks: [],
    });

    expect(options.map((option) => option.value)).toEqual(["fullDay", "afternoon", "custom"]);
  });

  test("sem grade no dia restam o dia inteiro e o horário livre", () => {
    const options = buildBlockPeriodOptions({ date: monday, intervals: [], blocks: [] });

    expect(options.map((option) => option.value)).toEqual(["fullDay", "custom"]);
  });

  test("desabilita o que já esbarra num período bloqueado da mesma data", () => {
    const options = buildBlockPeriodOptions({
      date: monday,
      intervals: split,
      blocks: [
        block({ startLocal: "15:00:00", endLocal: "16:00:00" }),
        block({ id: "other-day", date: "2099-08-11" }),
      ],
    });

    expect(Object.fromEntries(options.map((option) => [option.value, option.disabled]))).toEqual({
      fullDay: true,
      morning: false,
      afternoon: true,
      custom: false,
    });
  });

  test("dia inteiro bloqueado não deixa nenhuma opção livre", () => {
    const options = buildBlockPeriodOptions({ date: monday, intervals: split, blocks: [block()] });

    expect(options.every((option) => option.disabled)).toBe(true);
  });
});

describe("formatBlockPeriod", () => {
  test("mostra o horário do período e trata bloqueio sem horário como dia inteiro", () => {
    expect(formatBlockPeriod(block({ startLocal: "14:00:00", endLocal: "18:00:00" }))).toBe("14:00–18:00");
    expect(formatBlockPeriod(block())).toBe("Dia inteiro");
    // Resposta de uma API anterior aos períodos, sem os campos.
    expect(formatBlockPeriod({})).toBe("Dia inteiro");
  });
});

describe("validateCustomRange", () => {
  test("exige início e fim, com o fim depois do início", () => {
    expect(validateCustomRange({ start: "", end: "18:00" })).toBe("Informe o início e o fim do período.");
    expect(validateCustomRange({ start: "18:00", end: "14:00" })).toBe(
      "O fim do período deve ser depois do início.",
    );
    expect(validateCustomRange({ start: "14:00", end: "14:00" })).toBe(
      "O fim do período deve ser depois do início.",
    );
    expect(validateCustomRange({ start: "14:00", end: "15:30" })).toBeNull();
  });
});

describe("countOpenAppointmentsInRange", () => {
  function appointment(
    startUtc: string,
    endUtc: string,
    status: Appointment["status"] = "Confirmed",
  ): Appointment {
    return {
      id: startUtc,
      patientId: "patient",
      patientName: "Marina Oliveira",
      doctorUserId: "doctor",
      startUtc,
      endUtc,
      type: "InPerson",
      status,
      notes: null,
      createdAtUtc: "2099-08-01T12:00:00Z",
    };
  }
  const timeZone = "America/Sao_Paulo";
  // No horário da clínica: 09:00, 13:30–14:00, 14:30 (aguardando), 15:00 (cancelada) e 16:00 (realizada).
  const appointments = [
    appointment("2099-08-10T12:00:00Z", "2099-08-10T12:30:00Z"),
    appointment("2099-08-10T16:30:00Z", "2099-08-10T17:00:00Z"),
    appointment("2099-08-10T17:30:00Z", "2099-08-10T18:00:00Z", "AwaitingPatientAction"),
    appointment("2099-08-10T18:00:00Z", "2099-08-10T18:30:00Z", "Cancelled"),
    appointment("2099-08-10T19:00:00Z", "2099-08-10T19:30:00Z", "Completed"),
  ];

  test("conta só as consultas em aberto que tocam o trecho, com fim exclusivo", () => {
    expect(countOpenAppointmentsInRange({ appointments, range: null, timeZone })).toBe(3);
    expect(
      countOpenAppointmentsInRange({ appointments, range: { start: "14:00", end: "18:00" }, timeZone }),
    ).toBe(1);
    expect(
      countOpenAppointmentsInRange({ appointments, range: { start: "13:45", end: "14:00" }, timeZone }),
    ).toBe(1);
    expect(
      countOpenAppointmentsInRange({ appointments, range: { start: "09:30", end: "13:30" }, timeZone }),
    ).toBe(0);
  });
});

describe("bloqueio de vários dias", () => {
  function appointment(
    startUtc: string,
    endUtc: string,
    status: Appointment["status"] = "Confirmed",
  ): Appointment {
    return {
      id: startUtc,
      patientId: "patient",
      patientName: "Marina Oliveira",
      doctorUserId: "doctor",
      startUtc,
      endUtc,
      type: "InPerson",
      status,
      notes: null,
      createdAtUtc: "2099-08-01T12:00:00Z",
    };
  }

  test("lista as datas do período com as duas pontas, atravessando mês e ano", () => {
    expect(listDatesInRange("2099-12-30", "2100-01-02")).toEqual([
      "2099-12-30",
      "2099-12-31",
      "2100-01-01",
      "2100-01-02",
    ]);
    expect(listDatesInRange(monday, monday)).toEqual([monday]);
    expect(listDatesInRange("2099-08-12", monday)).toEqual([]);
    expect(listDatesInRange(monday, "")).toEqual([]);
    expect(nextDateOnly("2099-12-31")).toBe("2100-01-01");
  });

  test("a data final tem de vir depois do dia e caber no limite da API", () => {
    expect(validateBlockRange(monday, "2099-08-14")).toBeNull();
    expect(validateBlockRange(monday, monday)).toBe("A data final deve ser depois de 10/08/2099.");
    expect(validateBlockRange(monday, "2099-08-01")).toBe("A data final deve ser depois de 10/08/2099.");
    expect(validateBlockRange(monday, "2100-08-10")).toBeNull();
    expect(validateBlockRange(monday, "2100-08-11")).toBe("O período pode ter no máximo 366 dias.");
    expect(validateBlockRange("", "2099-08-14")).toBe("Informe a data final do bloqueio.");
  });

  test("o período bloqueia as datas livres e deixa como está quem já tem bloqueio", () => {
    const plan = planBlockRange({
      date: monday,
      until: "2099-08-14",
      blocks: [
        block({ id: "folga", date: "2099-08-11" }),
        block({ id: "tarde", date: "2099-08-13", startLocal: "14:00:00", endLocal: "18:00:00" }),
        // Fora do período: não interfere.
        block({ id: "depois", date: "2099-08-20" }),
      ],
    });

    expect(plan).toEqual({ dates: [monday, "2099-08-12", "2099-08-14"], skipped: 2 });
  });

  test("conta as consultas em aberto que caem nos dias a bloquear", () => {
    const appointments = [
      appointment("2099-08-10T12:00:00Z", "2099-08-10T12:30:00Z"),
      // 23:00 de terça em São Paulo, já quarta em UTC: conta na terça.
      appointment("2099-08-12T02:00:00Z", "2099-08-12T02:30:00Z"),
      appointment("2099-08-12T15:00:00Z", "2099-08-12T15:30:00Z", "Cancelled"),
      appointment("2099-08-13T15:00:00Z", "2099-08-13T15:30:00Z", "Completed"),
      appointment("2099-08-14T15:00:00Z", "2099-08-14T15:30:00Z", "AwaitingPatientAction"),
    ];

    expect(
      countOpenAppointmentsOnDates({
        appointments,
        dates: [monday, "2099-08-11", "2099-08-12", "2099-08-13"],
        timeZone: "America/Sao_Paulo",
      }),
    ).toBe(2);
  });

  test("sugere o próximo dia de atendimento que ainda não está bloqueado por inteiro", () => {
    const intervals = [...split, interval("08:00:00", "12:00:00", "Wednesday")];

    // Sábado: pula para a segunda.
    expect(firstBlockableDate({ today: "2099-08-08", intervals, blocks: [] })).toBe(monday);
    // Segunda bloqueada inteira: vai para a quarta; bloqueio de horário não tira o dia.
    expect(
      firstBlockableDate({
        today: "2099-08-08",
        intervals,
        blocks: [
          block({ id: "folga" }),
          block({ id: "tarde", date: "2099-08-12", startLocal: "14:00:00", endLocal: "18:00:00" }),
        ],
      }),
    ).toBe("2099-08-12");
    // Sem grade nenhuma, fica hoje.
    expect(firstBlockableDate({ today: "2099-08-08", intervals: [], blocks: [] })).toBe("2099-08-08");
  });
});
