import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { titleLink } from "../../lib/titleLink.ts";

export type CardProps = Omit<ComponentProps<"section">, "title"> & {
  /** The card's heading, on the left of its heading row. */
  title?: ReactNode;
  /** A count or a date, on the right of the heading row. */
  caption?: ReactNode;
  /** A `StatusLabel`, after the caption. */
  status?: ReactNode;
  /** A `ghost` button, in a row of its own under the content. */
  footer?: ReactNode;
};

/** Whether React would show anything for it. A count of 0 is shown. */
function isGiven(node: ReactNode): boolean {
  return node != null && typeof node !== "boolean" && node !== "";
}

/**
 * The box a screen's content sits in, from shadcn/ui's card, with Enzo's look.
 * Content put straight into it reaches its edges. `CardBody` gives it padding.
 */
export function Card({ title, caption, status, footer, className, children, ...props }: CardProps) {
  const shownCaption = isGiven(caption) ? (
    <div data-slot="card-caption" className="text-xs text-muted-foreground only:ml-auto">
      {caption}
    </div>
  ) : null;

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
      {isGiven(title) || isGiven(caption) || isGiven(status) ? (
        <div
          data-slot="card-header"
          className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 md:px-4"
        >
          {isGiven(title) ? (
            <h2 className={`text-lg font-semibold wrap-anywhere ${titleLink}`}>{title}</h2>
          ) : null}
          {isGiven(status) ? (
            <div className="flex flex-wrap items-center gap-2 only:ml-auto">
              {shownCaption}
              {status}
            </div>
          ) : (
            shownCaption
          )}
        </div>
      ) : null}
      {children}
      {isGiven(footer) ? (
        <div data-slot="card-footer" className="border-t px-3 py-2 md:px-4">
          {footer}
        </div>
      ) : null}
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

export type CardNoteProps = ComponentProps<"p">;

/** A muted paragraph in a `CardBody`, such as why a goal matters. */
export function CardNote({ className, ...props }: CardNoteProps) {
  return (
    <p
      data-slot="card-note"
      className={cn("wrap-anywhere text-muted-foreground", className)}
      {...props}
    />
  );
}

export type CardGridProps = ComponentProps<"div">;

/** Sets cards side by side where each has at least 480px, and in one column otherwise. */
export function CardGrid({ className, ...props }: CardGridProps) {
  return (
    <div
      data-slot="card-grid"
      className={cn(
        "grid grid-cols-[repeat(auto-fit,minmax(min(--spacing(120),100%),1fr))] items-start gap-4",
        className,
      )}
      {...props}
    />
  );
}
