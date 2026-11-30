import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { Field } from "./Field";
import { normalizeRqe, rqeHint } from "./rqe";

type RqeFieldProps = Omit<ComponentPropsWithoutRef<typeof Field>, "label" | "inputMode">;

/** RQE do médico, ao lado da especialidade a que ele se refere. Aceita só números. */
export const RqeField = forwardRef<HTMLInputElement, RqeFieldProps>(
  ({ onChange, hint = rqeHint, ...props }, ref) => (
    <Field
      ref={ref}
      label="RQE"
      inputMode="numeric"
      autoComplete="off"
      hint={hint}
      {...props}
      onChange={(event) => {
        // Sem `maxLength`: ele cortaria o texto colado antes de sobrarem só os dígitos.
        event.target.value = normalizeRqe(event.target.value);
        onChange?.(event);
      }}
    />
  ),
);

RqeField.displayName = "RqeField";
