import { describe, expect, it } from "vitest";
import {
  addDays,
  dayOf,
  dayRange,
  freeSlots,
  readAppointmentForm,
  readHoursForm,
  timeOf,
  today,
  weekdayOf,
  weekStart,
} from "./schema";

describe("datas da agenda (fuso da clínica)", () => {
  it("hoje usa o fuso de Brasília, não UTC", () => {
    expect(today(new Date("2026-12-22T01:30:00Z"))).toBe("2026-12-21");
  });
  it("semana começa na segunda", () => {
    expect(weekStart("2026-12-21")).toBe("2026-12-21"); // segunda
    expect(weekStart("2026-12-27")).toBe("2026-12-21"); // domingo
    expect(weekStart("2027-01-01")).toBe("2026-12-28"); // sexta, virada de ano
  });
  it("intervalo do dia em UTC", () => {
    expect(dayRange("2026-12-21")).toEqual({ start: "2026-12-21T03:00:00.000Z", end: "2026-12-22T03:00:00.000Z" });
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("hora e dia exibidos no fuso local", () => {
    expect(timeOf("2026-12-22T01:30:00Z")).toBe("22:30");
    expect(dayOf("2026-12-22T01:30:00Z")).toBe("2026-12-21");
  });
});

describe("formulário de horário", () => {
  const base = {
    contactId: "11111111-1111-4111-8111-111111111111",
    day: "2026-12-22",
    time: "14:30",
    duration: "30",
    kind: "retorno",
    professionalId: "",
    notes: "",
  };
  const form = (o: Record<string, string>) => {
    const f = new FormData();
    Object.entries({ ...base, ...o }).forEach(([k, v]) => f.set(k, v));
    return f;
  };
  it("converte data e hora locais para UTC", () => {
    const r = readAppointmentForm(form({}));
    expect(r.success && r.data.startsAt).toBe("2026-12-22T17:30:00.000Z");
    expect(r.success && r.data.professionalId).toBeNull();
  });
  it("recusa hora, data e contato inválidos", () => {
    expect(readAppointmentForm(form({ time: "25:00" })).success).toBe(false);
    expect(readAppointmentForm(form({ day: "2026-13-40" })).success).toBe(false);
    expect(readAppointmentForm(form({ contactId: "" })).success).toBe(false);
    expect(readAppointmentForm(form({ duration: "600" })).success).toBe(false);
  });
});

describe("horários do profissional", () => {
  const read = (o: Record<string, string>) => {
    const f = new FormData();
    Object.entries(o).forEach(([k, v]) => f.set(k, v));
    return readHoursForm(f);
  };
  it("lê dois períodos e trata vazio como folga", () => {
    expect(read({ s1_1: "08:00", e1_1: "12:00", s1_2: "14:00", e1_2: "18:00", s2_1: "", e2_1: "" })).toEqual({
      hours: [
        { weekday: 1, start: 480, end: 720 },
        { weekday: 1, start: 840, end: 1080 },
      ],
    });
  });
  it("recusa período pela metade, invertido ou misturado", () => {
    expect(read({ s1_1: "08:00" })).toEqual({ error: "Segunda: preencha o início e o fim." });
    expect(read({ s7_1: "12:00", e7_1: "08:00" })).toHaveProperty("error");
    expect(read({ s1_1: "08:00", e1_1: "12:00", s1_2: "11:00", e1_2: "13:00" })).toHaveProperty("error");
  });
  it("sugere os horários livres mais próximos", () => {
    const open = [{ start: 480, end: 720 }];
    expect(freeSlots(open, [{ start: 540, end: 570 }], 30, 540)).toEqual(["08:15", "08:30", "09:30", "09:45"]);
    expect(freeSlots(open, [{ start: 480, end: 720 }], 30, 540)).toEqual([]);
    expect(freeSlots(open, [], 30, 540, 690)).toEqual(["11:30"]);
    expect(weekdayOf("2026-12-27")).toBe(7);
  });
});
