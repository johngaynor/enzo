import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type EmptyStateProps = ComponentProps<"div"> & {
  /** A button, or a link styled with `buttonVariants()`, shown below the sentence. */
  action?: ReactNode;
};

/** What a card or a screen says when there is nothing in it: one sentence, as `children`. */
export function EmptyState({ action, className, children, ...props }: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center gap-2 px-6 py-12 text-center text-muted-foreground",
        className,
      )}
      {...props}
    >
      <p>{children}</p>
      {action}
    </div>
  );
}
