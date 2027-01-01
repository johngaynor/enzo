import { Input } from "@base-ui/react/input";
import { cn } from "../../lib/cn.ts";
import { Field, type FieldProps, fieldEdge } from "../field/Field.tsx";

export type TimeFieldProps = Pick<FieldProps, "label" | "error" | "className"> & {
  /** The time on the 24-hour clock, such as "13:05". Empty text is no time. */
  value: string;
  /** Gets the time in the same form, or empty text while it isn't a whole time. */
  onValueChange: (time: string) => void;
  disabled?: boolean;
};

/**
 * A time of day with its label, in the browser's own time input. The device decides
 * how the time looks and is picked. `className` goes around the whole field.
 */
export function TimeField({
  label,
  error,
  className,
  value,
  onValueChange,
  disabled,
}: TimeFieldProps) {
  return (
    <Field label={label} error={error} className={className}>
      {(control) => (
        <Input
          {...control}
          data-slot="time-field"
          type="time"
          value={value}
          onValueChange={(next) => onValueChange(next)}
          disabled={disabled}
          // An iPhone otherwise gives the input a look and a width of its own.
          className={cn(fieldEdge, "h-(--control-h) appearance-none")}
        />
      )}
    </Field>
  );
}
