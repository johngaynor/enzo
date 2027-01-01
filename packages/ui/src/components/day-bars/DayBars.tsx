import { cva } from "class-variance-authority";
import { cn } from "../../lib/cn.ts";
import { showDay } from "../date-picker/days.ts";

export type DayBarsDay = {
  /** The day as text, such as 2027-01-04. */
  day: string;
  /** How many were done on it. */
  done: number;
  /** Out of how many. */
  planned: number;
};

export type DayBarsProps = {
  /** What is counted, such as "Tasks done out of tasks planned". Only a screen reader hears it. */
  label: string;
  /** The days to compare, in order. At least one. */
  days: DayBarsDay[];
  /** The day to mark as today, as text. Without it, or when it isn't among the days, none is. */
  today?: string;
  /** `small` has lower bars, with the weekday alone under each. */
  size?: "default" | "small";
  className?: string;
};

const trackVariants = cva("relative flex items-end justify-center", {
  variants: { size: { default: "h-24", small: "h-12" } },
});

/** How high a day stands: what was planned, or what was done when that is more. */
const sizeOf = ({ done, planned }: DayBarsDay) => Math.max(done, planned);

const percent = (part: number, whole: number) => `${(part * 100) / whole}%`;

/** A day without its year, "Mon 4 Jan". The year is left out when it is that of the second day. */
const nameOf = (day: string) => showDay(day, day);

/**
 * One bar per day, showing done out of planned. Each is as tall as its day
 * against the tallest one, and full when everything planned, or more, was done.
 */
export function DayBars({ label, days, today, size = "default", className }: DayBarsProps) {
  const tallest = Math.max(...days.map(sizeOf));
  const heard = days.map(
    ({ day, done, planned }) =>
      `${nameOf(day)} ${done} of ${planned}${day === today ? " today" : ""}`,
  );

  return (
    // A screen reader hears the label in place of everything inside.
    <div
      data-slot="day-bars"
      role="img"
      aria-label={`${label}: ${heard.join(", ")}`}
      className={cn("grid auto-cols-fr grid-flow-col gap-1.5 md:gap-3", className)}
    >
      {days.map((each) => {
        const { day, done, planned } = each;
        const [weekday, date] = nameOf(day).split(" ");
        const isToday = day === today;
        const isEmpty = sizeOf(each) === 0;

        return (
          <div key={day} data-slot="day-bars-day" className="flex flex-col gap-1.5 text-center">
            <div data-slot="day-bars-track" className={trackVariants({ size })}>
              {!isEmpty && (
                <div
                  data-slot="day-bars-bar"
                  className="flex w-full max-w-10 items-end rounded-sm bg-mark-muted"
                  style={{ height: percent(sizeOf(each), tallest) }}
                >
                  <div
                    data-slot="day-bars-fill"
                    className="w-full rounded-sm bg-mark"
                    style={{ height: percent(done, sizeOf(each)) }}
                  />
                </div>
              )}
              {isToday && (
                <div
                  data-slot="day-bars-today"
                  className="absolute inset-x-1 top-full h-0.5 bg-needle"
                />
              )}
            </div>
            {size === "default" && (
              <span data-slot="day-bars-count" className="text-ui font-medium text-foreground">
                {isEmpty ? "–" : `${done}/${planned}`}
              </span>
            )}
            <span
              data-slot="day-bars-name"
              className={cn(
                "text-xs",
                isToday ? "font-medium text-foreground" : "text-muted-foreground",
              )}
            >
              {weekday}
              {size === "default" && <span className="hidden md:inline">{` ${date}`}</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
