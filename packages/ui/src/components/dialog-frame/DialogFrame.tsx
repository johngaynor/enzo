import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type DialogFrameProps = Pick<DialogPrimitive.Popup.Props, "initialFocus"> & {
  /** Names the dialog, on the screen and for a screen reader. */
  title: string;
  /** What the body holds, in one column. */
  children: ReactNode;
  /** The buttons at the foot. */
  actions: ReactNode;
  /** Makes the body and actions one form, with these props. */
  form?: Omit<ComponentProps<"form">, "children" | "className">;
};

const fade = [
  "transition-opacity duration-(--duration-fast)",
  "data-starting-style:opacity-0 data-ending-style:opacity-0",
];

/** Between the dialog and its body. It shrinks with the dialog, so that the body scrolls. */
const sections = "flex min-h-0 flex-col gap-3";

/**
 * What shows when a dialog or a confirmation is open: the scrim, and a box with
 * a title, a body and actions. Below 768px the box is a sheet along the bottom
 * edge, and from there it is centred. Only this package's own components use it,
 * each inside its own Base UI root.
 */
export function DialogFrame({ title, children, actions, form, initialFocus }: DialogFrameProps) {
  const content = (
    <>
      {/* Its own padding keeps it from cutting off a field's focus ring. */}
      <div
        data-slot="dialog-body"
        className="relative flex min-h-0 flex-col gap-4 overflow-y-auto px-5 py-1"
      >
        {children}
      </div>
      <div data-slot="dialog-actions" className="flex shrink-0 flex-wrap justify-end gap-2 px-5">
        {actions}
      </div>
    </>
  );

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop
        data-slot="dialog-backdrop"
        className={cn("fixed inset-0 z-50 bg-scrim", fade)}
      />
      <DialogPrimitive.Viewport
        data-slot="dialog-viewport"
        className="fixed inset-0 z-50 flex items-end justify-center pt-[calc(--spacing(8)+env(safe-area-inset-top))] md:items-center md:p-8"
      >
        <DialogPrimitive.Popup
          data-slot="dialog"
          initialFocus={initialFocus}
          className={cn(
            "flex max-h-full w-full flex-col gap-3 rounded-t-xl md:max-w-md md:rounded-xl",
            // The sheet's buttons keep clear of the phone's home indicator.
            "pt-5 pb-[calc(--spacing(5)+env(safe-area-inset-bottom))] md:pb-5",
            "bg-popover text-popover-foreground shadow-overlay outline-none",
            fade,
          )}
        >
          <DialogPrimitive.Title
            data-slot="dialog-title"
            className="shrink-0 px-5 text-lg font-semibold"
          >
            {title}
          </DialogPrimitive.Title>
          {form ? (
            <form {...form} className={sections}>
              {content}
            </form>
          ) : (
            <div className={sections}>{content}</div>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Viewport>
    </DialogPrimitive.Portal>
  );
}
