import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { Ellipsis, Trash2 } from "lucide-react";
import { Fragment, type ReactElement } from "react";
import { cn } from "../../lib/cn.ts";
import { Button } from "../button/Button.tsx";
import { ClearOfEdges } from "../clear-of-edges/ClearOfEdges.tsx";
import { ignoreHeldEnter } from "../date-picker/Month.tsx";

export type MenuItem = {
  /** A verb with its object, such as "Edit task". No two items share one. */
  label: string;
  onSelect: () => void;
} & (
  | {
      /** An icon element, such as `<Pencil />`. */
      icon: ReactElement;
      destructive?: never;
    }
  | {
      /** Shows the item in the `destructive` colour with a bin icon. */
      destructive: true;
      icon?: never;
    }
);

export type MenuProps = {
  /** Names the button, such as "Open the menu for Run 6 miles". */
  label: string;
  /** The actions, in the order they are listed. At most one is `destructive`, and it is the last. */
  items: MenuItem[];
};

/**
 * A more button for the end of a row or of a card's heading row, and the list of
 * actions that it opens, from shadcn/ui's Base UI dropdown menu.
 */
export function Menu({ label, items }: MenuProps) {
  return (
    <MenuPrimitive.Root>
      <MenuPrimitive.Trigger
        data-slot="menu"
        aria-label={label}
        onKeyDown={ignoreHeldEnter}
        render={<Button variant="ghost" size="icon" />}
      >
        <Ellipsis aria-hidden="true" strokeWidth={1.75} />
      </MenuPrimitive.Trigger>
      <MenuPrimitive.Portal>
        <ClearOfEdges>
          {(room) => (
            <MenuPrimitive.Positioner
              align="end"
              sideOffset={4}
              collisionPadding={room}
              className="z-50"
            >
              <MenuPrimitive.Popup
                data-slot="menu-list"
                className={cn(
                  "max-h-(--available-height) w-56 max-w-(--available-width) overflow-y-auto",
                  "rounded-lg bg-popover p-1 text-popover-foreground shadow-overlay outline-none",
                  "transition-opacity duration-(--duration-fast) data-ending-style:opacity-0 data-starting-style:opacity-0",
                )}
              >
                {items.map((item, index) => (
                  <Fragment key={item.label}>
                    {item.destructive && index > 0 && (
                      <MenuPrimitive.Separator
                        data-slot="menu-separator"
                        className="my-1 h-px bg-border"
                      />
                    )}
                    <MenuPrimitive.Item
                      data-slot="menu-item"
                      onClick={() => item.onSelect()}
                      onKeyDown={(event) => {
                        // The Enter that opened the list may still be held, and must not pick from it.
                        if (event.key === "Enter" && event.repeat) {
                          event.preventBaseUIHandler();
                        }
                      }}
                      className={cn(
                        "flex min-h-(--row-h) cursor-pointer items-center gap-2 rounded-md px-2 text-ui select-none",
                        "outline-none data-highlighted:bg-accent",
                        // The list would clip a ring that sits outside the item.
                        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                        "pointer-coarse:min-h-11 pointer-coarse:text-base",
                        item.destructive && "text-destructive",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="flex shrink-0 [&_svg]:size-4 [&_svg]:stroke-[1.75]"
                      >
                        {item.destructive ? <Trash2 /> : item.icon}
                      </span>
                      <span className="min-w-0 wrap-anywhere">{item.label}</span>
                    </MenuPrimitive.Item>
                  </Fragment>
                ))}
              </MenuPrimitive.Popup>
            </MenuPrimitive.Positioner>
          )}
        </ClearOfEdges>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}
