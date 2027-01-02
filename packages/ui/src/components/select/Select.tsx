import { Select as SelectPrimitive } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../../lib/cn.ts";
import { ClearOfEdges } from "../clear-of-edges/ClearOfEdges.tsx";
import { Field, type FieldProps, fieldEdge } from "../field/Field.tsx";

export type SelectProps = Pick<FieldProps, "label" | "hideLabel" | "className"> & {
  /** What to pick from, in the order it is listed. Each `value` is there once. */
  options: { value: string; label: string }[];
  /** The `value` of the picked option, or `null` when none is picked. */
  value: string | null;
  onValueChange: (value: string) => void;
  /** Shows while none is picked, such as "Pick a goal". */
  placeholder?: string;
  disabled?: boolean;
};

/**
 * Picks one from a short list, from shadcn/ui's Base UI select. `className`
 * goes around the label and the control together.
 */
export function Select({
  label,
  hideLabel,
  className,
  options,
  value,
  onValueChange,
  placeholder,
  disabled,
}: SelectProps) {
  // A value that no option has counts as none picked, so that a raw id never shows.
  const picked = options.find((option) => option.value === value);

  return (
    // Without the field's full width, a form still stretches it, and in a row it is as wide as its content.
    <Field label={label} hideLabel={hideLabel} className={cn("w-auto max-w-full", className)}>
      {(control) => (
        <SelectPrimitive.Root
          items={options}
          value={picked?.value ?? null}
          onValueChange={(next) => {
            if (next !== null) {
              onValueChange(next);
            }
          }}
          disabled={disabled}
        >
          <SelectPrimitive.Trigger
            data-slot="select"
            id={control.id}
            className={cn(
              fieldEdge,
              "flex h-(--control-h) items-center justify-between gap-2 text-left",
              // A button takes the weight around it, which is medium in a setting row.
              "font-normal",
            )}
          >
            <SelectPrimitive.Value
              data-slot="select-value"
              className={cn("min-w-0 truncate", !picked && "text-muted-foreground")}
            >
              {() => picked?.label ?? placeholder}
            </SelectPrimitive.Value>
            <ChevronDown
              aria-hidden="true"
              strokeWidth={1.75}
              className="size-4 shrink-0 text-muted-foreground"
            />
          </SelectPrimitive.Trigger>
          <SelectPrimitive.Portal>
            <ClearOfEdges>
              {(room) => (
                <SelectPrimitive.Positioner
                  alignItemWithTrigger={false}
                  align="start"
                  sideOffset={4}
                  collisionPadding={room}
                  className="z-50"
                >
                  <SelectPrimitive.Popup
                    data-slot="select-list"
                    className={cn(
                      "max-h-(--available-height) min-w-(--anchor-width) max-w-(--available-width) overflow-y-auto",
                      "rounded-lg bg-popover p-1 text-popover-foreground shadow-overlay outline-none",
                      "transition-opacity duration-(--duration-fast) data-ending-style:opacity-0 data-starting-style:opacity-0",
                    )}
                  >
                    {options.map((option) => (
                      <SelectPrimitive.Item
                        key={option.value}
                        value={option.value}
                        data-slot="select-option"
                        className={cn(
                          "flex min-h-(--row-h) cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-ui select-none",
                          "outline-none data-highlighted:bg-accent",
                          // The list would clip a ring that sits outside the option.
                          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                          "pointer-coarse:min-h-11 pointer-coarse:text-base",
                        )}
                      >
                        <SelectPrimitive.ItemText className="min-w-0 wrap-anywhere">
                          {option.label}
                        </SelectPrimitive.ItemText>
                        {/* Every option keeps room for the tick, so that the labels don't shift. */}
                        <span data-slot="select-tick" className="size-4 shrink-0">
                          <SelectPrimitive.ItemIndicator className="flex">
                            <Check aria-hidden="true" strokeWidth={1.75} className="size-4" />
                          </SelectPrimitive.ItemIndicator>
                        </span>
                      </SelectPrimitive.Item>
                    ))}
                  </SelectPrimitive.Popup>
                </SelectPrimitive.Positioner>
              )}
            </ClearOfEdges>
          </SelectPrimitive.Portal>
        </SelectPrimitive.Root>
      )}
    </Field>
  );
}
