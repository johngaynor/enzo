import { Input } from "@base-ui/react/input";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";
import { Field, type FieldProps, fieldEdge } from "../field/Field.tsx";

export type MoneyFieldProps = Omit<
  ComponentProps<typeof Input>,
  keyof FieldProps | "type" | "inputMode" | "defaultValue" | "value" | "onValueChange"
> &
  Omit<FieldProps, "children"> & {
    /** The amount as text, such as "4,210.55". */
    value: string;
    /** Gets the text just as it was typed. The screen checks and rounds it. */
    onValueChange: (value: string) => void;
    /** Stands after the input in place of the dollar sign, such as "%". */
    unit?: string;
  };

/**
 * An amount in dollars and cents with its label, or in another `unit`. `className`
 * goes around the whole field, and every other input prop goes on the input.
 */
export function MoneyField({
  id,
  label,
  hideLabel,
  hint,
  error,
  unit,
  className,
  placeholder = unit ? undefined : "0.00",
  onValueChange,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}: MoneyFieldProps) {
  return (
    <Field
      id={id}
      label={label}
      hideLabel={hideLabel}
      hint={hint}
      error={error}
      className={cn(
        // A long hint or error wraps under the input. It would otherwise widen the field,
        // which squeezes the title of a list row that has the field at its end.
        hideLabel && [
          "*:data-[slot=field-hint]:w-0 *:data-[slot=field-hint]:min-w-full",
          "*:data-[slot=field-error]:w-0 *:data-[slot=field-error]:min-w-full",
        ],
        className,
      )}
    >
      {(control) => {
        const markId = `${control.id}-${unit ? "unit" : "sign"}`;
        const mark = (
          <span
            data-slot={unit ? "money-field-unit" : "money-field-sign"}
            id={markId}
            className="text-ui font-normal whitespace-nowrap text-muted-foreground"
          >
            {unit || "$"}
          </span>
        );
        return (
          <div
            data-slot="money-field-row"
            className={cn("flex items-center gap-1.5", hideLabel && "justify-end")}
          >
            {unit ? null : mark}
            <Input
              data-slot="money-field"
              className={cn(fieldEdge, "h-(--control-h) w-32 shrink-0 text-right")}
              {...props}
              id={control.id}
              inputMode="decimal"
              placeholder={placeholder}
              onValueChange={(next) => onValueChange(next)}
              aria-describedby={[markId, control["aria-describedby"], describedBy]
                .filter(Boolean)
                .join(" ")}
              aria-invalid={control["aria-invalid"] ?? invalid}
            />
            {unit ? mark : null}
          </div>
        );
      }}
    </Field>
  );
}
