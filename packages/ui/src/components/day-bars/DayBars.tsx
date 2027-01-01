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

export type DayBarsAmount = {
  /** The day as text, such as 2027-01-04. */
  day: string;
  /** How much there was of it on the day, in any unit, such as minutes. */
  amount: number;
  /** How the amount reads, such as "8h 05". An amount of 0 reads as an en dash instead. */
  text: string;
};

export type DayBarsProps = {
  /**
   * What is counted, such as "Tasks done out of tasks planned" or "Hours worked".
   * Only a screen reader hears it.
   */
  label: string;
  /** The days to compare, in order, all done out of planned or all one amount. At least one. */
  days: DayBarsDay[] | DayBarsAmount[];
  /** The day to mark as today, as text. Without it, or when it isn't among the days, none is. */
  today?: string;
  /**
   * `small` has lower bars, with the weekday under each and no date. Done out of
   * planned shows no counts there, and one amount still shows its text.
   */
  size?: "default" | "small";
  className?: string;
};

const trackVariants = cva("relative flex items-end justify-center", {
  variants: { size: { default: "h-24", small: "h-12" } },
});

const isAmount = (each: DayBarsDay | DayBarsAmount): each is DayBarsAmount => "amount" in each;

/** How high a day stands: its amount, or what was planned, or what was done when that is more. */
const sizeOf = (each: DayBarsDay | DayBarsAmount) =>
  isAmount(each) ? each.amount : Math.max(each.done, each.planned);

/** What a screen reader hears of a day, after its name. */
function heardOf(each: DayBarsDay | DayBarsAmount): string {
  if (isAmount(each)) {
    return each.amount === 0 ? "none" : each.text;
  }
  return `${each.done} of ${each.planned}`;
}

/** What shows under a day's bar, over its name. */
function shownOf(each: DayBarsDay | DayBarsAmount): string {
  if (sizeOf(each) === 0) {
    return "–";
  }
  return isAmount(each) ? each.text : `${each.done}/${each.planned}`;
}

const percent = (part: number, whole: number) => `${(part * 100) / whole}%`;

/** A day without its year, "Mon 4 Jan". The year is left out when it is that of the second day. */
const nameOf = (day: string) => showDay(day, day);

/**
 * One bar per day, each as tall as its day against the tallest one. It shows done
 * out of planned, and is full when everything planned, or more, was done. Or it
 * shows one amount, with nothing behind it.
 */
export function DayBars({ label, days, today, size = "default", className }: DayBarsProps) {
  const tallest = Math.max(...days.map(sizeOf));
  const heard = days.map(
    (each) => `${nameOf(each.day)} ${heardOf(each)}${each.day === today ? " today" : ""}`,
  );
  // Small days of one amount stand closer, so that "8h 05" fits under each in a side column.
  const isClose = size === "small" && days.some(isAmount);

  return (
    // A screen reader hears the label in place of everything inside.
    <div
      data-slot="day-bars"
      role="img"
      aria-label={`${label}: ${heard.join(", ")}`}
      className={cn(
        "grid auto-cols-fr grid-flow-col",
        isClose ? "gap-1" : "gap-1.5 md:gap-3",
        className,
      )}
    >
      {days.map((each) => {
        const { day } = each;
        const [weekday, date] = nameOf(day).split(" ");
        const isToday = day === today;
        const height = percent(sizeOf(each), tallest);
        const smallText = cn(
          "text-xs",
          isToday ? "font-medium text-foreground" : "text-muted-foreground",
        );

        return (
          <div key={day} data-slot="day-bars-day" className="flex flex-col gap-1.5 text-center">
            <div data-slot="day-bars-track" className={trackVariants({ size })}>
              {sizeOf(each) === 0 ? null : isAmount(each) ? (
                <div
                  data-slot="day-bars-bar"
                  className="w-full max-w-10 rounded-sm bg-mark"
                  style={{ height }}
                />
              ) : (
                <div
                  data-slot="day-bars-bar"
                  className="flex w-full max-w-10 items-end rounded-sm bg-mark-muted"
                  style={{ height }}
                >
                  <div
                    data-slot="day-bars-fill"
                    className="w-full rounded-sm bg-mark"
                    style={{ height: percent(each.done, sizeOf(each)) }}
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
            {(size === "default" || isAmount(each)) && (
              <span
                data-slot="day-bars-count"
                className={
                  size === "default"
                    ? "text-ui font-medium text-foreground"
                    : cn("whitespace-nowrap", smallText)
                }
              >
                {shownOf(each)}
              </span>
            )}
            <span data-slot="day-bars-name" className={smallText}>
              {weekday}
              {size === "default" && <span className="hidden md:inline">{` ${date}`}</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
