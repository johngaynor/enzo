import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { ignoreHeldEnter } from "../date-picker/Month.tsx";

export type DialogProps = {
  open: boolean;
  /** Gets `false` when Escape asks for the dialog to close. The screen then closes it. */
  onOpenChange: (open: boolean) => void;
  /** What the dialog does, such as "Add goal". It names the dialog for a screen reader too. */
  title: string;
  /** The fields, in one column. */
  children: ReactNode;
  /** The buttons at the foot. With `onSubmit`, one of them has `type="submit"`. */
  actions: ReactNode;
  /** Makes the body and actions one form, and is called when it is submitted. */
  onSubmit?: () => void;
};

const fade = [
  "transition-opacity duration-(--duration-fast)",
  "data-starting-style:opacity-0 data-ending-style:opacity-0",
];

/** Between the dialog and its body. It shrinks with the dialog, so that the body scrolls. */
const frame = "flex min-h-0 flex-col gap-3";

/**
 * Asks for something over the page, in shadcn/ui's Base UI dialog. Below 768px
 * it is a sheet along the bottom edge, and from there a centred box. Only the
 * screen closes it, so a submit that fails can leave it open with an error.
 */
export function Dialog({ open, onOpenChange, title, children, actions, onSubmit }: DialogProps) {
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
    // A press outside would lose what was typed, so it doesn't close the dialog.
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => onOpenChange(next)}
      disablePointerDismissal
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          data-slot="dialog-backdrop"
          className={cn("fixed inset-0 z-50 bg-scrim", fade)}
        />
        <DialogPrimitive.Viewport
          data-slot="dialog-viewport"
          className="fixed inset-0 z-50 flex items-end justify-center pt-8 md:items-center md:p-8"
        >
          <DialogPrimitive.Popup
            data-slot="dialog"
            className={cn(
              "flex max-h-full w-full flex-col gap-3 rounded-t-xl py-5 md:max-w-md md:rounded-xl",
              "bg-popover text-popover-foreground shadow-overlay outline-none",
              fade,
            )}
          >
            <DialogPrimitive.Title
              data-slot="dialog-title"
              className="shrink-0 px-5 text-lg font-semibold tracking-tight"
            >
              {title}
            </DialogPrimitive.Title>
            {onSubmit ? (
              <form
                // The screen says what is wrong with a field, not the browser.
                noValidate
                className={frame}
                onSubmit={(event) => {
                  event.preventDefault();
                  onSubmit();
                }}
                // A held Enter would submit again and again. In a text area it adds lines.
                onKeyDown={(event) => {
                  if (!(event.target instanceof HTMLTextAreaElement)) {
                    ignoreHeldEnter(event);
                  }
                }}
              >
                {content}
              </form>
            ) : (
              <div className={frame}>{content}</div>
            )}
          </DialogPrimitive.Popup>
        </DialogPrimitive.Viewport>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
