import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type ColumnsProps = ComponentProps<"div"> & {
  /**
   * Secondary facts. The phone drops this column, so nothing may be only here.
   * Without any, the main column stands alone.
   */
  side?: ReactNode;
};

/**
 * A main column with a side column to its right, or below it where both don't fit.
 * The main one takes almost all the extra room. Below `md` only the main one shows.
 */
export function Columns({ side, children, className, ...props }: ColumnsProps) {
  return (
    <div
      data-slot="columns"
      className={cn("flex flex-wrap items-start gap-6", className)}
      {...props}
    >
      <div className="flex min-w-0 grow-999 basis-130 flex-col gap-4">{children}</div>
      {side ? (
        <aside className="hidden min-w-0 grow basis-75 flex-col gap-4 md:flex">{side}</aside>
      ) : null}
    </div>
  );
}
