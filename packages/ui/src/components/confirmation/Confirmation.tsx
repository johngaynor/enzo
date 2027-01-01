import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Trash2 } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { Button } from "../button/Button.tsx";
import { ignoreHeldEnter } from "../date-picker/Month.tsx";
import { DialogFrame } from "../dialog-frame/DialogFrame.tsx";

export type ConfirmationProps = {
  open: boolean;
  /** Gets `false` when any of its buttons or Escape closes it. The screen then closes it. */
  onOpenChange: (open: boolean) => void;
  /** The question, such as "Delete this goal?". */
  title: string;
  /** What goes, and what stays: text, or paragraphs. Each paragraph after the first is muted. */
  children: ReactNode;
  /** A verb with its object, such as "Delete goal". */
  confirmLabel: string;
  /** Called only by a press of the confirming button, before it closes. */
  onConfirm: () => void;
  /** Gives the confirming button a bin and the `destructive` look. Without it, it is `primary`. */
  destructive?: boolean;
  /** One other way out, such as "Drop goal". It closes the confirmation too. */
  alternative?: { label: string; onSelect: () => void };
};

/**
 * Asks before something that is hard to take back, in shadcn/ui's Base UI alert
 * dialog. Cancel has the focus when it opens, so Enter alone confirms nothing.
 */
export function Confirmation({
  open,
  onOpenChange,
  title,
  children,
  confirmLabel,
  onConfirm,
  destructive = true,
  alternative,
}: ConfirmationProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  const closeAfter = (act?: () => void) => () => {
    // The buttons stay while it fades out, when a second click must not confirm again.
    if (open) {
      act?.();
      onOpenChange(false);
    }
  };

  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogFrame
        title={title}
        initialFocus={cancelRef}
        actions={
          // The Enter that opened it may still be held, and must not press a button.
          <>
            <Button
              ref={cancelRef}
              variant="ghost"
              onKeyDown={ignoreHeldEnter}
              onClick={closeAfter()}
            >
              Cancel
            </Button>
            {alternative && (
              <Button
                variant="outline"
                onKeyDown={ignoreHeldEnter}
                onClick={closeAfter(alternative.onSelect)}
              >
                {alternative.label}
              </Button>
            )}
            <Button
              variant={destructive ? "destructive" : "primary"}
              onKeyDown={ignoreHeldEnter}
              onClick={closeAfter(onConfirm)}
            >
              {destructive && <Trash2 aria-hidden="true" strokeWidth={1.75} />}
              {confirmLabel}
            </Button>
          </>
        }
      >
        <AlertDialog.Description
          data-slot="confirmation-text"
          // Paragraphs can't sit in the paragraph that this is by default.
          render={<div />}
          className="flex flex-col gap-4 text-ui wrap-anywhere [&>p+p]:text-muted-foreground"
        >
          {children}
        </AlertDialog.Description>
      </DialogFrame>
    </AlertDialog.Root>
  );
}
