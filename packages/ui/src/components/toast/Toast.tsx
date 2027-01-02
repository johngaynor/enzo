import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import { CircleCheck } from "lucide-react";
import { createContext, type ReactNode, useCallback, useContext, useRef } from "react";
import { cn } from "../../lib/cn.ts";
import { Button } from "../button/Button.tsx";

export type ToastOptions = {
  /** What the app did, as one short sentence: "Task moved to Fri 15 Jan." */
  text: string;
  /** One thing to do about it, most often to undo it. */
  action?: { label: string; onSelect: () => void };
};

type ShowToast = (toast: ToastOptions) => void;

/** How long a toast shows, in milliseconds. One with an action gives time to reach it. */
const PLAIN_MS = 5_000;
const ACTION_MS = 10_000;

const ToastContext = createContext<ShowToast | null>(null);

export type ToastProviderProps = { children?: ReactNode };

/**
 * Shows the toasts of everything inside it, one at a time, from shadcn/ui's
 * Base UI toast. An app has one, around all of its screens.
 */
export function ToastProvider({ children }: ToastProviderProps) {
  return (
    <ToastPrimitive.Provider>
      <Toasts>{children}</Toasts>
    </ToastPrimitive.Provider>
  );
}

/** Gives the function that shows a toast. It stays the same from one render to the next. */
export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) {
    throw new Error("useToast needs a ToastProvider around it.");
  }
  return show;
}

function Toasts({ children }: ToastProviderProps) {
  const { toasts, add, close } = ToastPrimitive.useToastManager();
  const lastId = useRef<string | null>(null);

  const show = useCallback<ShowToast>(
    ({ text, action }) => {
      // Base UI's own limit would only hide the old toast, and show it again after the new one.
      if (lastId.current !== null) {
        close(lastId.current);
      }
      let pressed = false;
      const id = add({
        title: text,
        timeout: action ? ACTION_MS : PLAIN_MS,
        actionProps: action && {
          children: action.label,
          onClick: () => {
            // A second press can come before the toast is gone.
            if (pressed) {
              return;
            }
            pressed = true;
            close(id);
            action.onSelect();
          },
        },
      });
      lastId.current = id;
    },
    [add, close],
  );

  return (
    <ToastContext value={show}>
      {children}
      <ToastPrimitive.Portal>
        {/* No larger than the toast, since the time stands still while the pointer is on it. */}
        <ToastPrimitive.Viewport
          data-slot="toast-viewport"
          className={cn(
            "fixed inset-x-4 z-50 mx-auto w-fit max-w-md outline-none",
            // The phone's tab bar is there below 768px.
            "bottom-[calc(var(--tabbar-space)+--spacing(4))]",
            "md:bottom-[calc(--spacing(4)+env(safe-area-inset-bottom))]",
          )}
        >
          {toasts.map((toast) => (
            <ToastPrimitive.Root
              key={toast.id}
              toast={toast}
              swipeDirection={[]}
              data-slot="toast"
              className={cn(
                "flex items-center gap-3 rounded-lg border bg-popover px-3 py-2 text-ui text-popover-foreground shadow-raised",
                toast.actionProps && "pr-2",
                "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                // It goes without a fade, so that it never shows beside the one that takes its place.
                "transition-opacity duration-(--duration-base) data-ending-style:hidden data-starting-style:opacity-0",
              )}
            >
              <CircleCheck
                aria-hidden="true"
                strokeWidth={1.75}
                className="size-4 shrink-0 text-success"
              />
              {/* A heading by default, which would put it among the screen's own. */}
              <ToastPrimitive.Title render={<p />} className="min-w-0 wrap-anywhere" />
              <ToastPrimitive.Action render={<Button variant="ghost" />} />
            </ToastPrimitive.Root>
          ))}
        </ToastPrimitive.Viewport>
      </ToastPrimitive.Portal>
    </ToastContext>
  );
}
