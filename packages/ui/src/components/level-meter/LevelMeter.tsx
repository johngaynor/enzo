import { cn } from "../../lib/cn.ts";

export type LevelMeterProps = {
  /** What is rated, such as "Stress". Only a screen reader hears it. */
  label: string;
  /** How high it is rated: a whole number from 1 to 5, which the caller makes sure of. */
  level: number;
  className?: string;
};

const marks = [1, 2, 3, 4, 5];

/** A rating of 1 to 5, as five small marks with the first ones filled. */
export function LevelMeter({ label, level, className }: LevelMeterProps) {
  return (
    <span
      data-slot="level-meter"
      role="img"
      aria-label={`${label} ${level} of 5`}
      className={cn("inline-flex shrink-0 gap-0.5", className)}
    >
      {marks.map((mark) => (
        <span
          key={mark}
          data-slot="level-meter-mark"
          className={cn("h-3 w-1 rounded-sm", mark <= level ? "bg-mark" : "bg-mark-muted")}
        />
      ))}
    </span>
  );
}
