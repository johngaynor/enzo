import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { ignoreHeldEnter } from "../date-picker/Month.tsx";
import { DialogFrame } from "../dialog-frame/DialogFrame.tsx";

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

/**
 * Asks for something over the page, in shadcn/ui's Base UI dialog. Below 768px
 * it is a sheet along the bottom edge, and from there a centred box. Only the
 * screen closes it, so a submit that fails can leave it open with an error.
 */
export function Dialog({ open, onOpenChange, title, children, actions, onSubmit }: DialogProps) {
  return (
    // A press outside would lose what was typed, so it doesn't close the dialog.
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => onOpenChange(next)}
      disablePointerDismissal
    >
      <DialogFrame
        title={title}
        actions={actions}
        form={
          onSubmit && {
            // The screen says what is wrong with a field, not the browser.
            noValidate: true,
            onSubmit: (event) => {
              event.preventDefault();
              onSubmit();
            },
            // A held Enter would submit again and again. In a text area it adds lines.
            onKeyDown: (event) => {
              if (!(event.target instanceof HTMLTextAreaElement)) {
                ignoreHeldEnter(event);
              }
            },
          }
        }
      >
        {children}
      </DialogFrame>
    </DialogPrimitive.Root>
  );
}
