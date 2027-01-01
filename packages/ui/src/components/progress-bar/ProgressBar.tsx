import { Progress } from "@base-ui/react/progress";
import { cn } from "../../lib/cn.ts";

export type ProgressBarProps = {
  /** How many are finished, or the amount so far with a `target`. */
  done: number;
  /**
   * Out of how many. With a `target` it is where the bar ends, above 0 and no smaller
   * than the target. Make it larger, so that there is room past the mark.
   */
  total: number;
  /** What is counted, such as "Deliverables finished". Only a screen reader hears it. */
  label: string;
  className?: string;
} & (
  | {
      /** The amount aimed for, on the scale of `done` and `total`. It is a mark on the bar. */
      target: number;
      /**
       * What a screen reader hears in place of the count, such as "41h 10m of 40h". The
       * bar doesn't show it, so the screen puts the same words above.
       */
      valueText: string;
    }
  | { target?: never; valueText?: never }
);

/**
 * A bar with its count, from shadcn/ui's Base UI progress. The bar is full at
 * the total and beyond, and the count always gives the real numbers. With a
 * `target` it has a mark there, which the bar can run past, and no count.
 */
export function ProgressBar({
  done,
  total,
  target,
  valueText,
  label,
  className,
}: ProgressBarProps) {
  const count = `${done} of ${total}`;
  // A bar out of 0 would divide by zero, so 0 of 0 is drawn as 0 of 1.
  const max = total === 0 ? 1 : total;

  return (
    <Progress.Root
      data-slot="progress-bar"
      value={Math.min(done, max)}
      max={max}
      aria-label={label}
      getAriaValueText={() => valueText ?? count}
      className={cn("flex items-center gap-3", className)}
    >
      <div data-slot="progress-bar-area" className="relative min-w-12 flex-1">
        <Progress.Track
          data-slot="progress-bar-track"
          className="h-1 overflow-hidden rounded-sm bg-mark-muted"
        >
          <Progress.Indicator
            data-slot="progress-bar-indicator"
            className="h-full rounded-sm bg-mark"
          />
        </Progress.Track>
        {/* Beside the track and not in it, since the track would clip its ends. */}
        {target !== undefined && (
          <span
            data-slot="progress-bar-target"
            aria-hidden="true"
            className="absolute -inset-y-1 -ml-px w-0.5 rounded-full bg-tick"
            style={{ left: `${(target * 100) / total}%` }}
          />
        )}
      </div>
      {/* Hidden from a screen reader, which hears the count as the bar's value. */}
      {target === undefined && (
        <Progress.Value
          data-slot="progress-bar-count"
          aria-hidden
          className="shrink-0 whitespace-nowrap text-ui font-medium text-foreground"
        >
          {() => count}
        </Progress.Value>
      )}
    </Progress.Root>
  );
}
