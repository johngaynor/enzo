import { Input } from "@base-ui/react/input";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";
import { Field, type FieldProps, fieldEdge } from "../field/Field.tsx";

export type TextFieldProps = Omit<ComponentProps<typeof Input>, keyof FieldProps> &
  Omit<FieldProps, "children">;

/**
 * One line of text with its label, from shadcn/ui's Base UI input. `className`
 * goes around the whole field, and every other input prop goes on the input.
 */
export function TextField({
  id,
  label,
  hideLabel,
  hint,
  error,
  className,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}: TextFieldProps) {
  return (
    <Field
      id={id}
      label={label}
      hideLabel={hideLabel}
      hint={hint}
      error={error}
      className={className}
    >
      {(control) => (
        <Input
          data-slot="text-field"
          className={cn(fieldEdge, "h-(--control-h)")}
          {...props}
          id={control.id}
          aria-describedby={
            [control["aria-describedby"], describedBy].filter(Boolean).join(" ") || undefined
          }
          aria-invalid={control["aria-invalid"] ?? invalid}
        />
      )}
    </Field>
  );
}
