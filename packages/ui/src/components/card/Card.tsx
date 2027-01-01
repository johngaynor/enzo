import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type CardProps = Omit<ComponentProps<"section">, "title"> & {
  /** The card's heading, on the left of its heading row. */
  title?: ReactNode;
  /** A count or a date, on the right of the heading row. */
  caption?: ReactNode;
};

/** Whether React would show anything for it. A count of 0 is shown. */
function isGiven(node: ReactNode): boolean {
  return node != null && typeof node !== "boolean" && node !== "";
}

/**
 * The box a screen's content sits in, from shadcn/ui's card, with Enzo's look.
 * Content put straight into it reaches its edges. `CardBody` gives it padding.
 */
export function Card({ title, caption, className, children, ...props }: CardProps) {
  return (
    <section
      data-slot="card"
      // No overflow-hidden: it would cut off the focus rings of what is inside.
      className={cn(
        "min-w-0 rounded-xl border bg-card text-card-foreground shadow-raised",
        className,
      )}
      {...props}
    >
      {isGiven(title) || isGiven(caption) ? (
        <div
          data-slot="card-header"
          className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 md:px-4"
        >
          {isGiven(title) ? <h2 className="text-lg font-semibold">{title}</h2> : null}
          {isGiven(caption) ? (
            <div data-slot="card-caption" className="text-xs text-muted-foreground only:ml-auto">
              {caption}
            </div>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export type CardBodyProps = ComponentProps<"div">;

/** The padded part of a card. It needs no space above it right under the heading row. */
export function CardBody({ className, ...props }: CardBodyProps) {
  return (
    <div
      data-slot="card-body"
      className={cn(
        "flex flex-col gap-3 px-3 pt-4 pb-4 md:px-4 [[data-slot=card-header]+&]:pt-0",
        className,
      )}
      {...props}
    />
  );
}
