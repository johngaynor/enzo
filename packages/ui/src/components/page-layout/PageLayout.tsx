import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { type ReactElement, type ReactNode, useState } from "react";
import { Dial } from "../dial/Dial.tsx";

/** One place the navigation goes to. */
export type PageLayoutItem = {
  /** What `current` names it by. No two items share one, foot items included. */
  id: string;
  /** One word. On the phone a foot item shows only its icon, and a screen reader says this. */
  label: string;
  /** An icon element, such as `<Target />`. */
  icon: ReactElement;
  /** A link element with its address and no content, such as the router's link. */
  link: ReactElement;
  /** Keeps a main item out of the phone's tab bar, which has room for five. */
  railOnly?: boolean;
};

export type PageLayoutProps = {
  /** The main items: in the rail, and in the phone's tab bar but for those that are `railOnly`. */
  items: PageLayoutItem[];
  /** The rest: at the foot of the rail, and as icons in the phone's top bar. */
  footItems?: PageLayoutItem[];
  /** The id of the item that the screen belongs to. Left out, no item is marked. */
  current?: string;
  /** The screen. */
  children?: ReactNode;
};

/*
 * These classes don't go through `cn`. It takes `text-ui` for a colour, and
 * would drop it or the text colour beside it. So no two of them may conflict.
 */
const itemVariants = cva(
  [
    "relative flex items-center font-medium",
    "transition-colors duration-(--duration-fast) outline-none",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    // A finger needs a bigger target than a mouse, whatever the density.
    "pointer-coarse:min-h-11",
    "[&_svg]:stroke-[1.75]",
  ],
  {
    variants: {
      place: {
        rail: "h-(--row-h) shrink-0 gap-2 rounded-lg px-2 text-ui hover:bg-sidebar-accent hover:text-foreground [&_svg]:size-4",
        // The ring goes inside the tab, since the window's edge would cut it off.
        tab: "min-w-0 flex-1 flex-col justify-center gap-0.5 text-xs focus-visible:ring-inset [&_svg]:size-5",
        top: "size-(--control-h) shrink-0 justify-center rounded-lg pointer-coarse:min-w-11 [&_svg]:size-4",
      },
      current: {
        true: "text-foreground",
        false: "",
      },
    },
    compoundVariants: [
      { place: ["rail", "tab"], current: false, class: "text-muted-foreground" },
      // In the top bar an icon looks like a ghost button, so it is never muted.
      { place: "top", current: false, class: "text-foreground hover:bg-accent" },
      { place: ["rail", "top"], current: true, class: "bg-sidebar-accent" },
    ],
  },
);

/** The small racing red mark on the current item. */
const markVariants = cva("absolute bg-brand", {
  variants: {
    place: {
      rail: "inset-y-2 -left-3 w-0.75 rounded-r-xs",
      tab: "top-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-b-xs",
      top: "bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-t-xs",
    },
  },
});

type Place = NonNullable<VariantProps<typeof markVariants>["place"]>;

/** Puts an item's look, icon and label onto the link that the caller passed for it. */
function NavigationItem({
  item,
  place,
  current,
}: {
  item: PageLayoutItem;
  place: Place;
  current: boolean;
}) {
  return useRender({
    render: item.link,
    props: {
      className: itemVariants({ place, current }),
      "aria-current": current ? "page" : undefined,
      children: (
        <>
          {current && <span aria-hidden="true" className={markVariants({ place })} />}
          <span aria-hidden="true">{item.icon}</span>
          <span className={place === "top" ? "sr-only" : undefined}>{item.label}</span>
        </>
      ),
    },
  });
}

/**
 * Puts Enzo's navigation around a screen: a rail on the left from 768px wide,
 * and a tab bar with a top bar below that. Each item is the caller's own link,
 * so this knows no addresses.
 */
export function PageLayout({ items, footItems = [], current, children }: PageLayoutProps) {
  // CSS starts an animation again each time its element comes back from
  // `display: none`, as when the window crosses 768px. So once one dial has
  // played its startup, neither has one.
  const [opening, setOpening] = useState(true);
  const endOpening = () => setOpening(false);
  const show = (list: PageLayoutItem[], place: Place) =>
    list.map((item) => (
      <NavigationItem key={item.id} item={item} place={place} current={item.id === current} />
    ));

  return (
    <div
      data-slot="page-layout"
      className="flex min-h-dvh flex-col bg-background text-foreground md:flex-row"
    >
      <nav
        data-slot="page-layout-rail"
        aria-label="Main"
        // A phone turned sideways shows the rail too, with its notch at one side.
        className="sticky top-0 hidden h-dvh w-[calc(var(--sidebar-width)+env(safe-area-inset-left))] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-sidebar-border bg-sidebar pt-3 pr-3 pb-[calc(--spacing(3)+env(safe-area-inset-bottom))] pl-[calc(--spacing(3)+env(safe-area-inset-left))] md:flex"
      >
        <span className="flex items-center gap-2 px-2 pt-2 pb-4 text-lg font-semibold">
          <Dial
            startup={opening}
            onAnimationEnd={endOpening}
            aria-hidden="true"
            className="size-6"
          />
          Enzo
        </span>
        {show(items, "rail")}
        <div className="mt-auto flex flex-col gap-0.5">{show(footItems, "rail")}</div>
      </nav>

      <header
        data-slot="page-layout-top-bar"
        // Its padding is the phone's status bar, with a ground of its own, and its row is 44px at
        // least below that.
        className="sticky top-0 z-10 flex min-h-[calc(--spacing(11)+env(safe-area-inset-top))] items-center justify-between bg-background px-5 pt-[env(safe-area-inset-top)] before:absolute before:inset-x-0 before:top-0 before:h-[env(safe-area-inset-top)] before:bg-status-bar md:hidden"
      >
        <span className="flex items-center gap-2 text-lg font-semibold">
          <Dial
            startup={opening}
            onAnimationEnd={endOpening}
            aria-hidden="true"
            className="size-5"
          />
          Enzo
        </span>
        <div className="flex items-center gap-2">{show(footItems, "top")}</div>
      </header>

      {/* Isolated, so that nothing in the screen shows over the phone's bars. */}
      <main className="isolate flex w-full min-w-0 max-w-(--content-max) flex-1 flex-col gap-5 px-5 pt-4 pb-6 md:gap-6 md:p-8 md:pr-[calc(--spacing(8)+env(safe-area-inset-right))]">
        {children}
      </main>

      <nav
        data-slot="page-layout-tab-bar"
        aria-label="Main"
        className="sticky bottom-0 z-10 flex h-(--tabbar-space) shrink-0 border-t border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {show(
          items.filter(({ railOnly }) => !railOnly),
          "tab",
        )}
      </nav>
    </div>
  );
}
