import { Input } from "@base-ui/react/input";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";
import { Field, type FieldProps, fieldEdge } from "../field/Field.tsx";

export type TextFieldProps = Omit<ComponentProps<typeof Input>, keyof FieldProps> &
  Omit<FieldProps, "children"> & {
    /**
     * What the value is counted in, such as "hours a week". It stands after the
     * input, which is then only as wide as a short number.
     */
    unit?: string;
  };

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
  unit,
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
      {(control) => {
        const unitId = unit ? `${control.id}-unit` : undefined;
        const input = (
          <Input
            data-slot="text-field"
            className={cn(fieldEdge, "h-(--control-h)", unit && "w-18 shrink-0 text-right")}
            {...props}
            id={control.id}
            aria-describedby={
              [unitId, control["aria-describedby"], describedBy].filter(Boolean).join(" ") ||
              undefined
            }
            aria-invalid={control["aria-invalid"] ?? invalid}
          />
        );
        if (!unit) {
          return input;
        }
        return (
          // At the right where a setting row has its control there, so that the input
          // stays where it is when an error that is wider shows under it.
          <div data-slot="text-field-row" className="flex items-center gap-2 md:justify-end">
            {input}
            <span
              data-slot="text-field-unit"
              id={unitId}
              className="text-ui font-normal whitespace-nowrap text-muted-foreground"
            >
              {unit}
            </span>
          </div>
        );
      }}
    </Field>
  );
}
