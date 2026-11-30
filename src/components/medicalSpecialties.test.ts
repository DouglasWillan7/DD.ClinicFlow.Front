import { expect, test } from "vitest";
import { medicalSpecialties, specialtyOptions } from "./medicalSpecialties";

test("a lista tem as 55 especialidades da Resolução CFM nº 2.472/2026, sem repetição", () => {
  expect(medicalSpecialties).toHaveLength(55);
  expect(new Set(medicalSpecialties).size).toBe(55);
});

test("sem especialidade gravada, ou com uma da lista, as opções são só a lista do CFM", () => {
  expect(specialtyOptions(null)).toBe(medicalSpecialties);
  expect(specialtyOptions("")).toBe(medicalSpecialties);
  expect(specialtyOptions("Gastroenterologia")).toBe(medicalSpecialties);
});

test("especialidade gravada fora da lista entra no topo para não se perder ao salvar", () => {
  const options = specialtyOptions("Hepatologia");

  expect(options[0]).toBe("Hepatologia");
  expect(options.slice(1)).toEqual(medicalSpecialties);
});
