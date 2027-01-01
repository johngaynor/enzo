import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { linkTarget } from "../../lib/titleLink.ts";

export type PageHeaderProps = Omit<ComponentProps<"header">, "title" | "children"> & {
  /** The page's name, shown as its one `h1`. */
  title: string;
  /** The small line above the title, such as a date, or a link back with an icon after it. */
  eyebrow?: ReactNode;
  /** Buttons, or links that look like one. They wrap below the title when they don't fit. */
  actions?: ReactNode;
  /** A few small words after the actions, such as "Open until 12:00". */
  caption?: ReactNode;
};

/** The top of a screen: its title, a small line above it and its actions on the right. */
export function PageHeader({
  title,
  eyebrow,
  actions,
  caption,
  className,
  ...props
}: PageHeaderProps) {
  return (
    <header
      data-slot="page-header"
      className={cn("flex flex-wrap items-end justify-between gap-4", className)}
      {...props}
    >
      <div className="min-w-0">
        {eyebrow ? (
          <div
            className={cn(
              "flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground",
              linkTarget,
              "[&_a]:hover:text-foreground",
              "[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.75]",
            )}
          >
            {eyebrow}
          </div>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      </div>
      {actions || caption ? (
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {caption ? <span className="text-xs text-muted-foreground">{caption}</span> : null}
        </div>
      ) : null}
    </header>
  );
}
