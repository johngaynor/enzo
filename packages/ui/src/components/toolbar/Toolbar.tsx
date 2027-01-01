import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";

export type ToolbarProps = ComponentProps<"div">;

/**
 * The line under a screen's header that picks what the screen shows: the first
 * child at the left and the last at the right. They wrap where both don't fit.
 */
export function Toolbar({ className, ...props }: ToolbarProps) {
  return (
    <div
      data-slot="toolbar"
      className={cn("flex flex-wrap items-center justify-between gap-3", className)}
      {...props}
    />
  );
}
