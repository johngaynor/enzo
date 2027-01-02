import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { cva } from "class-variance-authority";
import { useId } from "react";
import { cn } from "../../lib/cn.ts";

export type RatingRowProps = {
  /** What is rated and which end is which, such as "Stress right now, from 1 (lowest) to 5 (highest)". It shows above the buttons. */
  label: string;
  /** What is rated, in a word, such as "Stress". A screen reader hears it in each button: "Stress 4 of 5". */
  name: string;
  /** The pressed number, from 1 to 5, or `null` for none. */
  value: number | null;
  /** Called with the new number when another button is pressed. */
  onValueChange: (value: number) => void;
  /** Turns all five off, such as while the rating is being saved. The pressed one still shows. */
  disabled?: boolean;
  className?: string;
};

const numbers = [1, 2, 3, 4, 5];

const numberVariants = cva(
  [
    "inline-flex h-(--control-h) flex-1 items-center justify-center md:w-11 md:flex-none",
    "rounded-lg border text-ui font-medium select-none",
    "transition-colors duration-(--duration-fast) outline-none",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:pointer-events-none disabled:opacity-50",
    // A finger needs a bigger target than a mouse, whatever the density.
    "pointer-coarse:min-h-11",
  ],
  {
    variants: {
      // The same for every number, since no rating is good or bad.
      pressed: {
        true: "border-primary bg-primary text-primary-foreground",
        false: "border-input bg-transparent text-foreground hover:bg-accent",
      },
    },
  },
);

/**
 * Five buttons, 1 to 5, with at most one pressed, from shadcn/ui's Base UI
 * toggle group. They share the full width below 768px. It keeps no state: the
 * pressed number is always the caller's `value`.
 */
export function RatingRow({
  label,
  name,
  value,
  onValueChange,
  disabled = false,
  className,
}: RatingRowProps) {
  const labelId = useId();
  return (
    <div data-slot="rating-row" className={cn("flex w-full min-w-0 flex-col gap-1.5", className)}>
      <span id={labelId} className="text-xs font-medium text-muted-foreground">
        {label}
      </span>
      <ToggleGroup
        aria-labelledby={labelId}
        value={value === null ? [] : [String(value)]}
        // The list is empty when the pressed number is pressed again, and it stays pressed.
        onValueChange={([pressed]: string[]) => {
          if (pressed !== undefined) {
            onValueChange(Number(pressed));
          }
        }}
        disabled={disabled}
        className="flex w-full gap-1.5"
      >
        {numbers.map((number) => (
          <Toggle
            key={number}
            data-slot="rating-row-number"
            value={String(number)}
            aria-label={`${name} ${number} of 5`}
            className={cn(numberVariants({ pressed: number === value }))}
          >
            {number}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}
