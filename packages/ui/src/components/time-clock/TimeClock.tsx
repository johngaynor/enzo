import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { Figure } from "../figure/Figure.tsx";

export type TimeClockProps = Omit<ComponentProps<"div">, "children"> & {
  /** A `StatusLabel` while the clock runs, or plain text, such as "Clocked out at 17:50". */
  status: ReactNode;
  /** The time worked, such as "1h 37m". Pass "–" when there is none. */
  value: string;
  /** What the value is, such as "this session · 5h 12m today". */
  label: string;
  /** The one button, which clocks in or out. */
  action: ReactNode;
};

/**
 * Whether a clock runs and the time on it, with the button that starts or stops it.
 * It has its own padding, so it goes straight into a `Card`.
 */
export function TimeClock({ status, value, label, action, className, ...props }: TimeClockProps) {
  return (
    <div
      data-slot="time-clock"
      className={cn("flex flex-wrap items-end justify-between gap-4 px-3 py-4 md:px-4", className)}
      {...props}
    >
      <div data-slot="time-clock-text" className="flex min-w-0 flex-col gap-1">
        <div
          data-slot="time-clock-status"
          className="flex text-xs font-medium text-muted-foreground"
        >
          {status}
        </div>
        <Figure size="large" value={value} label={label} />
      </div>
      {action}
    </div>
  );
}
