import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";

const figureVariants = cva("flex min-w-0 flex-col", {
  variants: { size: { default: "gap-0.5", large: "gap-1" } },
});

const valueVariants = cva("font-semibold text-foreground", {
  variants: { size: { default: "text-figure", large: "text-display-sm md:text-display" } },
});

const labelVariants = cva("text-muted-foreground", {
  variants: { size: { default: "text-xs", large: "text-ui" } },
});

export type FigureProps = Omit<ComponentProps<"div">, "children"> & {
  /** The count, such as "14 of 24". Pass "–" when there is none. */
  value: string | number;
  /** What is counted, such as "Tasks done". */
  label: string;
  /** The small line above the value, such as "Weekly snapshot · 4 to 10 Jan". */
  eyebrow?: string;
  /** `large` is the one headline of a record. The default is one of several side by side. */
  size?: "default" | "large";
};

/** A count, large over its label. */
export function Figure({
  value,
  label,
  eyebrow,
  size = "default",
  className,
  ...props
}: FigureProps) {
  return (
    <div data-slot="figure" className={cn(figureVariants({ size }), className)} {...props}>
      {eyebrow ? (
        <span className="text-xs font-medium text-muted-foreground">{eyebrow}</span>
      ) : null}
      <span className={valueVariants({ size })}>{value}</span>
      <span className={labelVariants({ size })}>{label}</span>
    </div>
  );
}

export type FigureRowProps = ComponentProps<"div">;

/** Sets figures side by side, each at least 132px wide, and wraps those that don't fit. */
export function FigureRow({ className, ...props }: FigureRowProps) {
  return (
    <div
      data-slot="figure-row"
      className={cn(
        "grid grid-cols-[repeat(auto-fit,minmax(min(--spacing(33),100%),1fr))] gap-4",
        className,
      )}
      {...props}
    />
  );
}
