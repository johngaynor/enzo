import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type EmptyStateProps = ComponentProps<"div"> & {
  /** A `Loader`, shown above the sentence while the content is loading. */
  mark?: ReactNode;
  /** A button, or a link styled with `buttonVariants()`, shown below the sentence. */
  action?: ReactNode;
};

/** What a card or a screen says when there is nothing in it: one sentence, as `children`. */
export function EmptyState({ mark, action, className, children, ...props }: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center px-6 text-center text-muted-foreground",
        mark ? "gap-3 py-16" : "gap-2 py-12",
        className,
      )}
      {...props}
    >
      {mark}
      <p>{children}</p>
      {action}
    </div>
  );
}
