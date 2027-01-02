import { cva } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { oneLineTitle, titleLink } from "../../lib/titleLink.ts";

export type ListProps = ComponentProps<"ul">;

/**
 * Holds `ListRow`s, `DateChangeRow`s, `AmountRow`s or `LevelRow`s, with a hairline above the
 * first and between them. As the first thing in a `Card` it has none above, since the card's
 * own edge is there.
 */
export function List({ className, ...props }: ListProps) {
  return (
    <ul
      data-slot="list"
      className={cn("divide-y border-t [[data-slot=card]>&:first-child]:border-t-0", className)}
      {...props}
    />
  );
}

/**
 * The title's two looks. They don't go through `cn`, which takes `text-ui` for
 * a colour and drops it when a text colour follows.
 */
const titleVariants = cva("text-ui", {
  variants: {
    oneLine: {
      false: ["wrap-anywhere", titleLink],
      true: oneLineTitle,
    },
    finished: {
      false: "font-medium text-foreground",
      true: "font-normal text-muted-foreground",
    },
  },
});

export type ListRowProps = Omit<ComponentProps<"li">, "title" | "children"> & {
  /** The thing's name, as text or a link. */
  title: ReactNode;
  /** One line of context under the title, or a `ProgressBar`. */
  detail?: ReactNode;
  /** What stands before the title, such as a drag handle and a checkbox. */
  before?: ReactNode;
  /** What stands after the title, such as a `ListRowValue` or a button. */
  after?: ReactNode;
  /** A control before `after` that the phone drops, so it must be in the row's menu too. */
  afterWide?: ReactNode;
  /** Mutes the title. */
  finished?: boolean;
  /** Marks the row of the thing that is open beside the list. */
  current?: boolean;
  /** Cuts a long title with an ellipsis in place of wrapping it. */
  oneLine?: boolean;
};

/** One thing in a `List`. Its height follows `data-density`. */
export function ListRow({
  className,
  title,
  detail,
  before,
  after,
  afterWide,
  finished = false,
  current = false,
  oneLine = false,
  ...props
}: ListRowProps) {
  return (
    <li
      data-slot="list-row"
      className={cn(
        "flex min-h-(--row-h) items-center gap-2 px-3 py-1 md:gap-3 md:px-4 md:py-1.5",
        // The ground lies under the row by itself, since rounding the row would bend its hairline.
        current && [
          "relative isolate before:absolute before:inset-0 before:-z-10",
          "before:rounded-lg before:bg-sidebar-accent",
        ],
        className,
      )}
      {...props}
    >
      {before ? (
        <div data-slot="list-row-before" className="flex shrink-0 items-center gap-2 md:gap-3">
          {before}
        </div>
      ) : null}
      <div data-slot="list-row-main" className="flex min-w-0 flex-1 flex-col">
        <div data-slot="list-row-title" className={titleVariants({ oneLine, finished })}>
          {title}
        </div>
        {detail ? (
          <div data-slot="list-row-detail" className="text-xs text-muted-foreground">
            {detail}
          </div>
        ) : null}
      </div>
      {after || afterWide ? (
        <div data-slot="list-row-after" className="flex shrink-0 items-center gap-2 md:gap-3">
          {afterWide ? (
            <div data-slot="list-row-after-wide" className="hidden items-center gap-3 md:flex">
              {afterWide}
            </div>
          ) : null}
          {after}
        </div>
      ) : null}
    </li>
  );
}

export type ListRowValueProps = ComponentProps<"span">;

/**
 * A short figure in the `after` of a `ListRow`, such as a length. Its least width
 * keeps what stands before it in line from row to row, and a longer one still fits.
 */
export function ListRowValue({ className, ...props }: ListRowValueProps) {
  return (
    <span
      data-slot="list-row-value"
      className={cn("min-w-18 text-right font-medium whitespace-nowrap", className)}
      {...props}
    />
  );
}
