import { useRender } from "@base-ui/react/use-render";
import { cva } from "class-variance-authority";
import type { ReactElement } from "react";
import { cn } from "../../lib/cn.ts";

/** One screen of the area. */
export type SectionNavItem = {
  /** What `current` names it by. No two items share one. */
  id: string;
  /** A word or two, such as "Month-end". */
  label: string;
  /** A link element with its address and no content, such as the router's link. */
  link: ReactElement;
};

export type SectionNavProps = {
  /** The area that the screens belong to, such as "Finance". Only a screen reader hears it. */
  label: string;
  /** Up to eight screens. */
  items: SectionNavItem[];
  /** The id of the open screen's item. Left out, no item is marked. */
  current?: string;
  className?: string;
};

const linkVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center px-3 md:px-2.5",
    "rounded-md text-ui font-medium whitespace-nowrap select-none",
    "transition-colors duration-(--duration-fast) outline-none",
    // The ring goes inside the link, since the row scrolls and would cut it off.
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
    // A finger needs a bigger target than a mouse, whatever the density.
    "pointer-coarse:min-h-11",
  ],
  {
    variants: {
      current: {
        true: "bg-background text-foreground shadow-ring",
        false: "text-muted-foreground",
      },
    },
  },
);

/** Puts an item's look and label onto the link that the caller passed for it. */
function SectionNavLink({ item, current }: { item: SectionNavItem; current: boolean }) {
  return useRender({
    render: item.link,
    props: {
      className: linkVariants({ current }),
      "aria-current": current ? "page" : undefined,
      children: item.label,
    },
  });
}

/**
 * A row of links to the screens of one area, with the open one marked. It is
 * as wide as its links, and scrolls sideways inside itself when they don't
 * fit. Each item is the caller's own link, so this knows no addresses.
 */
export function SectionNav({ label, items, current, className }: SectionNavProps) {
  return (
    <nav
      data-slot="section-nav"
      aria-label={label}
      className={cn(
        "flex min-h-(--control-h) w-fit max-w-full gap-0.5 overflow-x-auto rounded-lg bg-muted p-0.5",
        className,
      )}
    >
      {items.map((item) => (
        <SectionNavLink key={item.id} item={item} current={item.id === current} />
      ))}
    </nav>
  );
}
