import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { Check } from "lucide-react";
import { useId } from "react";
import { cn } from "../../lib/cn.ts";

export type CheckboxProps = Pick<
  CheckboxPrimitive.Root.Props,
  "checked" | "defaultChecked" | "onCheckedChange" | "disabled"
> & {
  /** The name of what it checks, such as "Run 6 miles". Only a screen reader hears it. */
  label: string;
};

/**
 * A box to check, from shadcn/ui's Base UI checkbox. The `label` element around
 * the box is its target, which grows for a finger while the box stays small.
 */
export function Checkbox({ label, ...props }: CheckboxProps) {
  const labelId = useId();

  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: Base UI's checkbox holds the input, which Biome can't see.
    <label
      data-slot="checkbox"
      className="relative inline-flex shrink-0 cursor-pointer items-center justify-center has-data-disabled:cursor-default pointer-coarse:min-h-11 pointer-coarse:min-w-11"
    >
      {/* The box is a span, which a label element doesn't name, so it points at its name. */}
      <CheckboxPrimitive.Root
        data-slot="checkbox-box"
        aria-labelledby={labelId}
        className={cn(
          "inline-flex size-4 shrink-0 items-center justify-center rounded-sm border border-input pointer-coarse:size-5",
          "transition-colors duration-(--duration-fast) outline-none",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          "data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground",
          "data-disabled:opacity-50",
        )}
        {...props}
      >
        <CheckboxPrimitive.Indicator data-slot="checkbox-tick" className="flex">
          <Check aria-hidden="true" strokeWidth={3} className="size-3.5 pointer-coarse:size-4" />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <span id={labelId} className="sr-only">
        {label}
      </span>
    </label>
  );
}
