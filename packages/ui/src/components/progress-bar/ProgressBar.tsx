import { Progress } from "@base-ui/react/progress";
import { cn } from "../../lib/cn.ts";

export type ProgressBarProps = {
  /** How many are finished. */
  done: number;
  /** Out of how many. */
  total: number;
  /** What is counted, such as "Deliverables finished". Only a screen reader hears it. */
  label: string;
  className?: string;
};

/**
 * A bar with its count, from shadcn/ui's Base UI progress. The bar is full at
 * the total and beyond, and the count always gives the real numbers.
 */
export function ProgressBar({ done, total, label, className }: ProgressBarProps) {
  const count = `${done} of ${total}`;
  // A bar out of 0 would divide by zero, so 0 of 0 is drawn as 0 of 1.
  const max = total === 0 ? 1 : total;

  return (
    <Progress.Root
      data-slot="progress-bar"
      value={Math.min(done, max)}
      max={max}
      aria-label={label}
      getAriaValueText={() => count}
      className={cn("flex items-center gap-3", className)}
    >
      <Progress.Track
        data-slot="progress-bar-track"
        className="h-1 min-w-12 flex-1 overflow-hidden rounded-sm bg-mark-muted"
      >
        <Progress.Indicator
          data-slot="progress-bar-indicator"
          className="h-full rounded-sm bg-mark"
        />
      </Progress.Track>
      {/* Hidden from a screen reader, which hears the count as the bar's value. */}
      <Progress.Value
        data-slot="progress-bar-count"
        aria-hidden
        className="shrink-0 whitespace-nowrap text-ui font-medium text-foreground"
      >
        {() => count}
      </Progress.Value>
    </Progress.Root>
  );
}
