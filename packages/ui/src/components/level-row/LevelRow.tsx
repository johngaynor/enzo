import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { LevelMeter } from "../level-meter/LevelMeter.tsx";

export type LevelRowProps = Omit<ComponentProps<"li">, "children"> & {
  /** When it was, on the 24-hour clock, such as "14:20". */
  time: string;
  /** What is rated, such as "Stress". Only a screen reader hears it. */
  label: string;
  /** How high it was rated: a whole number from 1 to 5, which the caller makes sure of. */
  level: number;
  /** A few words on it, each on a line of its own. Three at most, which the caller makes sure of. */
  lines?: readonly string[];
  /** A `Menu` at the end of the row. */
  after?: ReactNode;
};

/** One rated entry in a `List`. Its height follows `data-density`. */
export function LevelRow({
  time,
  label,
  level,
  lines = [],
  after,
  className,
  ...props
}: LevelRowProps) {
  return (
    <li
      data-slot="level-row"
      className={cn(
        "flex min-h-(--row-h) items-center gap-2 px-3 py-1 md:gap-3 md:px-4 md:py-1.5",
        className,
      )}
      {...props}
    >
      <span
        data-slot="level-row-time"
        className="w-11 shrink-0 font-mono text-xs text-muted-foreground"
      >
        {time}
      </span>
      <LevelMeter label={label} level={level} />
      {/* The meter says the number already. */}
      <span
        data-slot="level-row-number"
        aria-hidden="true"
        className="shrink-0 text-ui font-medium"
      >
        {level}
      </span>
      {lines.length > 0 ? (
        <div data-slot="level-row-lines" className="flex min-w-0 flex-1 flex-col">
          {lines.map((line, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two lines may read the same, and they hold no state and are never reordered.
            <p key={index} className="text-xs wrap-anywhere text-muted-foreground">
              {line}
            </p>
          ))}
        </div>
      ) : null}
      {after ? (
        // Without lines, nothing else pushes it to the right edge.
        <div data-slot="level-row-after" className="ml-auto flex shrink-0 items-center">
          {after}
        </div>
      ) : null}
    </li>
  );
}
