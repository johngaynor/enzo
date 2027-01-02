import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { cva } from "class-variance-authority";
import { useId, useState } from "react";
import { cn } from "../../lib/cn.ts";

export type ChoicePickerProps = {
  /** What is asked, such as "What is adding to it". It shows above the buttons, and names them as a group. */
  label: string;
  /** The names to choose from, in the order they show. No two are the same. */
  choices: string[];
  /** The pressed names. Empty for none. */
  value: string[];
  /** The names that can't be pressed now. One that is pressed already stays pressed. */
  unavailable?: string[];
  /** Called on each press with every name that is then pressed, in the order of `choices`. */
  onValueChange: (value: string[]) => void;
  className?: string;
};

const choiceVariants = cva(
  [
    // The height is a minimum, so that a very long name wraps and its button grows.
    "inline-flex min-h-(--control-h) max-w-full items-center justify-center px-3 py-1 wrap-anywhere",
    "rounded-full border text-ui font-medium select-none",
    "transition-colors duration-(--duration-fast) outline-none",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:pointer-events-none disabled:opacity-50",
    // A finger needs a bigger target than a mouse, whatever the density.
    "pointer-coarse:min-h-11",
  ],
  {
    variants: {
      // The same for every choice, since none is good or bad.
      pressed: {
        true: "border-primary bg-primary text-primary-foreground",
        false: "border-input bg-transparent text-foreground hover:bg-accent",
      },
    },
  },
);

/**
 * A button for each choice, any number of them pressed, from shadcn/ui's Base
 * UI toggle group. They wrap onto more lines. The pressed names are always the
 * caller's `value`, and all it remembers is which choice last had the focus.
 */
export function ChoicePicker({
  label,
  choices,
  value,
  unavailable = [],
  onValueChange,
  className,
}: ChoicePickerProps) {
  const labelId = useId();
  const [lastFocused, setLastFocused] = useState<string | null>(null);
  const available = choices.filter((choice) => !unavailable.includes(choice));
  // Base UI keeps Tab on the choice that last had the focus, also once that one
  // is unavailable, and Tab would then pass over the whole picker.
  const tabStop = available.find((choice) => choice === lastFocused) ?? available[0];
  return (
    <div
      data-slot="choice-picker"
      className={cn("flex w-full min-w-0 flex-col gap-1.5", className)}
    >
      <span id={labelId} className="text-xs font-medium text-muted-foreground">
        {label}
      </span>
      <ToggleGroup
        multiple
        aria-labelledby={labelId}
        value={value}
        // The group's own list is in the order of the presses.
        onValueChange={(pressed: string[]) =>
          onValueChange(choices.filter((choice) => pressed.includes(choice)))
        }
        className="flex w-full flex-wrap gap-1.5"
      >
        {choices.map((choice) => (
          <Toggle
            key={choice}
            data-slot="choice-picker-choice"
            value={choice}
            disabled={unavailable.includes(choice)}
            tabIndex={choice === tabStop ? 0 : -1}
            onFocus={() => setLastFocused(choice)}
            className={cn(choiceVariants({ pressed: value.includes(choice) }))}
          >
            {choice}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}
