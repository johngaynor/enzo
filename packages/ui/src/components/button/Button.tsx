import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../lib/cn.ts";

/**
 * The looks a button can have. RULES.md says when to use each.
 * Height, side padding and text size come from the density tokens, so a
 * button follows `data-density` without a size prop.
 */
export const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap select-none",
    "h-(--control-h) px-(--control-px) rounded-lg text-ui font-medium",
    "transition-colors duration-(--duration-fast) outline-none",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:pointer-events-none disabled:opacity-50",
    // A finger needs a bigger target than a mouse, whatever the density.
    "pointer-coarse:min-h-11 pointer-coarse:min-w-11",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    "[&_svg]:stroke-[1.75]",
  ],
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground hover:bg-primary/90",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        outline: "border border-input bg-transparent text-foreground hover:bg-accent",
        ghost: "text-foreground hover:bg-accent",
        destructive: "border border-input bg-transparent text-destructive hover:bg-accent",
      },
      size: {
        default: "",
        icon: "w-(--control-h) px-0",
      },
    },
    defaultVariants: { variant: "secondary", size: "default" },
  },
);

export type ButtonProps = ButtonPrimitive.Props & VariantProps<typeof buttonVariants>;

/**
 * A button, from shadcn/ui's Base UI button, with Enzo's looks.
 * It doesn't submit a form unless given `type="submit"`.
 */
export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
