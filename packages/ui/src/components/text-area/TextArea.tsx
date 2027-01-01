import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";
import { Field, type FieldProps, fieldEdge } from "../field/Field.tsx";

export type TextAreaProps = Omit<ComponentProps<"textarea">, keyof FieldProps> &
  Omit<FieldProps, "children">;

/**
 * A few sentences of text with their label, from shadcn/ui's textarea, which is
 * the browser's own since Base UI has none. `className` goes around the whole
 * field, and every other textarea prop goes on the textarea.
 */
export function TextArea({
  id,
  label,
  hideLabel,
  hint,
  error,
  className,
  rows = 3,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}: TextAreaProps) {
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
        <textarea
          data-slot="text-area"
          className={cn(fieldEdge, "py-1.5 resize-y")}
          rows={rows}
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
