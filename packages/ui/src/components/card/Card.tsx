import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { titleLink, valueLink } from "../../lib/titleLink.ts";

export type CardProps = Omit<ComponentProps<"section">, "title"> & {
  /** The card's heading, on the left of its heading row. */
  title?: ReactNode;
  /** A count or a date, on the right of the heading row, as text or a link element with no class of its own. */
  caption?: ReactNode;
  /** A `StatusLabel` after the caption, or two, such as a goal's status and its pace. */
  status?: ReactNode;
  /** A `Menu` for the thing that the card shows, at the end of the heading row. */
  actions?: ReactNode;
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
export function Card({
  title,
  caption,
  status,
  actions,
  footer,
  className,
  children,
  ...props
}: CardProps) {
  const shownCaption = isGiven(caption) ? (
    <div
      data-slot="card-caption"
      className={`text-xs text-muted-foreground only:ml-auto ${valueLink}`}
    >
      {caption}
    </div>
  ) : null;

  const hasHeading = isGiven(title) || isGiven(caption) || isGiven(status);
  const heading = (
    <>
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
    </>
  );
  const wraps = "flex flex-wrap items-center justify-between gap-3";
  const padding = "px-3 py-3 md:px-4";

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
      {isGiven(actions) ? (
        // The actions keep the top right corner, and the rest wraps beside them.
        <div data-slot="card-header" className={cn("flex items-start gap-3", padding)}>
          {hasHeading ? (
            // As tall as a button, so that one line of text is level with it.
            <div
              className={cn(wraps, "min-h-(--control-h) min-w-0 flex-1 pointer-coarse:min-h-11")}
            >
              {heading}
            </div>
          ) : null}
          <div data-slot="card-actions" className="ml-auto flex shrink-0 items-center">
            {actions}
          </div>
        </div>
      ) : hasHeading ? (
        <div data-slot="card-header" className={cn(wraps, padding)}>
          {heading}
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
        // Below setting rows, each of which has a hairline above it, it has one too.
        "[[data-slot=setting-row]~&]:border-t",
        className,
      )}
      {...props}
    />
  );
}

export type CardNoteProps = ComponentProps<"p">;

/** A muted paragraph in a `CardBody` or a section of a `FrozenRecord`, such as why a goal matters. */
export function CardNote({ className, ...props }: CardNoteProps) {
  return (
    <p
      data-slot="card-note"
      className={cn("wrap-anywhere text-muted-foreground", className)}
      {...props}
    />
  );
}

export type CardSubheadingProps = ComponentProps<"h3">;

/** A small heading over one of several lists in a card. It needs no space above it right under the heading row. */
export function CardSubheading({ className, ...props }: CardSubheadingProps) {
  return (
    <h3
      data-slot="card-subheading"
      className={cn(
        "px-3 pt-3 pb-1 text-xs font-medium text-muted-foreground md:px-4 [[data-slot=card-header]+&]:pt-0",
        className,
      )}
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

export type CardStackProps = ComponentProps<"div">;

/** Sets cards one under the other, 720px wide at most, so that a setting stays near its control. */
export function CardStack({ className, ...props }: CardStackProps) {
  return (
    <div
      data-slot="card-stack"
      className={cn("flex max-w-180 flex-col gap-4", className)}
      {...props}
    />
  );
}
