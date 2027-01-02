import { Popover } from "@base-ui/react/popover";
import { Calendar } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "../../lib/cn.ts";
import { ClearOfEdges } from "../clear-of-edges/ClearOfEdges.tsx";
import { Field, type FieldProps, fieldEdge } from "../field/Field.tsx";
import { isDay, openingDay, showDay } from "./days.ts";
import { ignoreHeldEnter, Month } from "./Month.tsx";

export type DatePickerProps = Pick<FieldProps, "label" | "hideLabel" | "error" | "className"> & {
  /** The day it is now, such as "2027-01-12". It is always a real day. */
  today: string;
  /** The picked day, such as "2027-03-10". Empty text, or text that isn't a real day, picks none. */
  value: string;
  /** Gets the day that was picked, in the same form. */
  onValueChange: (day: string) => void;
  disabled?: boolean;
};

/**
 * A field that shows a day and opens a month to pick another from, in shadcn/ui's
 * Base UI popover. `className` goes around the whole field.
 */
export function DatePicker({
  label,
  hideLabel,
  error,
  today,
  value,
  onValueChange,
  disabled,
  className,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(() => openingDay(value, today));
  const dayRef = useRef<HTMLButtonElement>(null);
  const picked = isDay(value);
  const shown = picked ? showDay(value, today) : "Pick a day";

  const onOpenChange = (next: boolean) => {
    if (next) {
      setAt(openingDay(value, today));
    }
    setOpen(next);
  };

  return (
    <Field label={label} hideLabel={hideLabel} error={error} className={className}>
      {(control) => (
        <Popover.Root open={open} onOpenChange={onOpenChange}>
          {/* The label element would name the button by the label alone, and hide the day. */}
          <Popover.Trigger
            data-slot="date-picker"
            type="button"
            id={control.id}
            aria-label={`${label}, ${shown}`}
            aria-describedby={control["aria-describedby"]}
            aria-invalid={control["aria-invalid"]}
            disabled={disabled}
            onKeyDown={ignoreHeldEnter}
            className={cn(
              fieldEdge,
              "flex h-(--control-h) items-center justify-between gap-2 text-left",
            )}
          >
            <span
              data-slot="date-picker-value"
              className={cn("truncate", !picked && "text-muted-foreground")}
            >
              {shown}
            </span>
            <Calendar
              aria-hidden="true"
              strokeWidth={1.75}
              className="size-4 shrink-0 text-muted-foreground"
            />
          </Popover.Trigger>
          <Popover.Portal>
            <ClearOfEdges>
              {(room) => (
                <Popover.Positioner
                  align="start"
                  sideOffset={4}
                  collisionPadding={room}
                  className="isolate z-50"
                >
                  <Popover.Popup
                    data-slot="date-picker-popup"
                    aria-label={label}
                    initialFocus={dayRef}
                    className={cn(
                      "rounded-xl bg-popover p-3 text-popover-foreground shadow-overlay outline-none",
                      "transition-opacity duration-(--duration-fast)",
                      "data-starting-style:opacity-0 data-ending-style:opacity-0",
                    )}
                  >
                    <Month
                      today={today}
                      value={value}
                      at={at}
                      onAtChange={setAt}
                      onPick={(day) => {
                        onValueChange(day);
                        setOpen(false);
                      }}
                      dayRef={dayRef}
                    />
                  </Popover.Popup>
                </Popover.Positioner>
              )}
            </ClearOfEdges>
          </Popover.Portal>
        </Popover.Root>
      )}
    </Field>
  );
}
