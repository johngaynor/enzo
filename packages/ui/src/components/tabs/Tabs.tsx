import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { cva } from "class-variance-authority";
import { cn } from "../../lib/cn.ts";

/** One choice in the row. */
export type TabsOption<Value extends string> = {
  /** What `value` and `onValueChange` name it by. No two options share one. */
  value: Value;
  /** One word. */
  label: string;
};

export type TabsProps<Value extends string> = {
  /** What the choices are of, such as "Period". Only a screen reader hears it. */
  label: string;
  /** Two to four choices. */
  options: readonly TabsOption<Value>[];
  /** The value of the picked option. */
  value: Value;
  /** Called with the new value when another choice is pressed. */
  onValueChange: (value: Value) => void;
  className?: string;
};

const optionVariants = cva(
  [
    "relative inline-flex min-w-0 flex-1 items-center justify-center px-1.5 md:flex-none md:px-2.5",
    "rounded-md text-ui font-medium whitespace-nowrap select-none",
    "transition-colors duration-(--duration-fast) outline-none",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    // The next choice would otherwise paint over the ring.
    "focus-visible:z-10",
    // A finger needs a bigger target than a mouse, whatever the density.
    "pointer-coarse:min-h-11",
  ],
  {
    variants: {
      picked: {
        true: "bg-background text-foreground shadow-ring",
        false: "text-muted-foreground",
      },
    },
  },
);

/**
 * A row of two to four choices with one picked, from shadcn/ui's Base UI toggle
 * group. It fills the width below 768px. It keeps no state: the picked choice
 * is always the caller's `value`.
 */
export function Tabs<Value extends string>({
  label,
  options,
  value,
  onValueChange,
  className,
}: TabsProps<Value>) {
  return (
    <ToggleGroup
      data-slot="tabs"
      aria-label={label}
      value={[value]}
      // The list is empty when the picked choice is pressed again, and it stays picked.
      onValueChange={([pressed]: Value[]) => {
        if (pressed !== undefined) {
          onValueChange(pressed);
        }
      }}
      className={cn(
        "flex min-h-(--control-h) w-full max-w-full gap-0.5 rounded-lg bg-muted p-0.5 md:inline-flex md:w-auto",
        className,
      )}
    >
      {options.map((option) => (
        <Toggle
          key={option.value}
          data-slot="tabs-option"
          value={option.value}
          className={cn(optionVariants({ picked: option.value === value }))}
        >
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
