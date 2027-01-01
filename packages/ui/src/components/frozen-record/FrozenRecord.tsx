import { Clock, Lock } from "lucide-react";
import { Children, type ComponentProps, type ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type FrozenMarkProps = {
  /** When the record froze, as text such as "Mon 11 Jan, 12:00". Leave it out while it is open. */
  frozenAt?: string;
  /** When an open record will freeze, as text. It doesn't show once there is a `frozenAt`. */
  freezesAt?: string;
};

/** Whether a record can still change, as an icon and words. A long text wraps. */
export function FrozenMark({ frozenAt, freezesAt }: FrozenMarkProps) {
  const Icon = frozenAt ? Lock : Clock;
  const openText = freezesAt ? `Not yet frozen. Freezes ${freezesAt}` : "Not yet frozen";
  return (
    <span
      data-slot="frozen-mark"
      className="inline-flex items-start gap-1 text-xs font-medium text-muted-foreground"
    >
      <Icon aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
      <span className="min-w-0">{frozenAt ? `Frozen ${frozenAt}` : openText}</span>
    </span>
  );
}

export type FrozenRecordTitleProps = ComponentProps<"h2">;

/** Heads a section of a `FrozenRecord` that brings no title of its own, such as "Tasks by day". */
export function FrozenRecordTitle({ className, ...props }: FrozenRecordTitleProps) {
  return (
    <h2
      data-slot="frozen-record-title"
      className={cn("text-lg font-semibold", className)}
      {...props}
    />
  );
}

export type FrozenRecordProps = ComponentProps<"article"> &
  FrozenMarkProps & {
    /** What the record shows first, such as a large count. It is shown as it is. */
    heading: ReactNode;
  };

/**
 * A record that freezes, such as a snapshot, on a ground of its own once it has.
 * Each child is one padded section with a hairline above it.
 */
export function FrozenRecord({
  heading,
  frozenAt,
  freezesAt,
  className,
  children,
  ...props
}: FrozenRecordProps) {
  return (
    <article
      data-slot="frozen-record"
      // No overflow-hidden: it would cut off the focus rings of what is inside.
      className={cn(
        "min-w-0 rounded-xl border text-card-foreground",
        frozenAt ? "bg-surface-frozen" : "bg-card",
        className,
      )}
      {...props}
    >
      <div
        data-slot="frozen-record-head"
        className="flex flex-wrap items-start justify-between gap-4 px-4 py-5 md:px-5"
      >
        <div data-slot="frozen-record-heading" className="min-w-0 wrap-anywhere">
          {heading}
        </div>
        <FrozenMark frozenAt={frozenAt} freezesAt={freezesAt} />
      </div>
      {/* `map` gives null for a child that is false or undefined. */}
      {Children.map(children, (child) =>
        child === null || child === "" ? null : (
          <div
            data-slot="frozen-record-section"
            className="flex flex-col gap-3 border-t px-4 py-4 md:px-5"
          >
            {child}
          </div>
        ),
      )}
    </article>
  );
}
