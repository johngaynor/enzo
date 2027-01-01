import type { ComponentProps, ReactElement, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { linkTarget } from "../../lib/titleLink.ts";
import { Button } from "../button/Button.tsx";

export type PageHeaderButtonProps = {
  /** An icon element, such as `<Plus />`. On the phone it is all that shows. */
  icon: ReactElement;
  /** A verb with its object, or what it starts. On the phone only a screen reader hears it. */
  label: string;
  onClick: () => void;
  /** Hides it from 1024px wide, where what it opens shows on the screen itself. */
  narrowOnly?: boolean;
};

/** A button for a header's `actions` that is only its icon on the phone. */
export function PageHeaderButton({
  icon,
  label,
  onClick,
  narrowOnly = false,
}: PageHeaderButtonProps) {
  return (
    <Button
      onClick={onClick}
      className={cn(
        // On the phone it looks like a ghost button, and is a finger's target whatever the pointer.
        "max-md:size-11 max-md:bg-transparent max-md:px-0 max-md:text-foreground max-md:hover:bg-accent",
        "max-md:[&_svg:not([class*='size-'])]:size-5",
        // It is taller than the title there, and stands centred on it without moving it.
        "max-md:-my-1.5",
        // Two stand close together, and the last one's icon, not its empty ground, ends where the
        // content below it does.
        "max-md:-mr-2 max-md:last:-mr-3",
        narrowOnly && "lg:hidden",
      )}
    >
      {icon}
      <span className="max-md:sr-only">{label}</span>
    </Button>
  );
}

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
