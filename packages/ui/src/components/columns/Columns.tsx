import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type ColumnsProps = ComponentProps<"div"> & {
  /**
   * Secondary facts. Without `keepSide` the phone drops this column, so nothing may be only here.
   * Without any, the main column stands alone.
   */
  side?: ReactNode;
  /** Keeps the side column on the phone, below the main one. */
  keepSide?: boolean;
};

/**
 * A main column with a side column to its right, or below it where both don't fit.
 * The main one takes almost all the extra room. Below `md` only the main one shows,
 * unless `keepSide` keeps the other.
 */
export function Columns({ side, keepSide = false, children, className, ...props }: ColumnsProps) {
  return (
    <div
      data-slot="columns"
      className={cn("flex flex-wrap items-start gap-6", className)}
      {...props}
    >
      <div className="flex min-w-0 grow-999 basis-130 flex-col gap-4">{children}</div>
      {side ? (
        <aside
          className={cn(
            "min-w-0 grow basis-75 flex-col gap-4",
            keepSide ? "flex" : "hidden md:flex",
          )}
        >
          {side}
        </aside>
      ) : null}
    </div>
  );
}
