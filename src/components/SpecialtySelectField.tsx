import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { SelectField } from "./Field";
import { specialtyOptions } from "./medicalSpecialties";

interface SpecialtySelectFieldProps
  extends Omit<ComponentPropsWithoutRef<typeof SelectField>, "label" | "children"> {
  /** Especialidade já gravada; continua entre as opções mesmo fora da lista do CFM. */
  savedValue?: string | null;
}

/** Especialidade do médico, escolhida na lista do CFM (`medicalSpecialties`). */
export const SpecialtySelectField = forwardRef<HTMLSelectElement, SpecialtySelectFieldProps>(
  ({ savedValue, ...props }, ref) => (
    <SelectField ref={ref} label="Especialidade" {...props}>
      <option value="">Sem especialidade</option>
      {specialtyOptions(savedValue).map((specialty) => (
        <option key={specialty} value={specialty}>{specialty}</option>
      ))}
    </SelectField>
  ),
);

SpecialtySelectField.displayName = "SpecialtySelectField";
