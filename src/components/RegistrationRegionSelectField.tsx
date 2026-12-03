import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { brazilianStateOptions } from "./address";
import { SelectField } from "./Field";

interface RegistrationRegionSelectFieldProps
  extends Omit<ComponentPropsWithoutRef<typeof SelectField>, "label" | "children"> {
  /** Região já gravada; continua entre as opções mesmo quando não é uma UF. */
  savedValue?: string | null;
}

/** Região do registro profissional emitido no Brasil: a UF, escolhida na lista dos 27 estados. */
export const RegistrationRegionSelectField = forwardRef<
  HTMLSelectElement,
  RegistrationRegionSelectFieldProps
>(({ savedValue, ...props }, ref) => (
  <SelectField ref={ref} label="Região do registro" {...props}>
    <option value="">Não informada</option>
    {brazilianStateOptions(savedValue).map((option) => (
      <option key={option.value} value={option.value}>{option.label}</option>
    ))}
  </SelectField>
));

RegistrationRegionSelectField.displayName = "RegistrationRegionSelectField";
