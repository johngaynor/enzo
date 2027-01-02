import { cva } from "class-variance-authority";
import { cn } from "../../lib/cn.ts";
import { showDay, showMonth } from "../date-picker/days.ts";

export type DayBarsDay = {
  /** The day as text, such as 2027-01-04. */
  day: string;
  /** How many were done on it. */
  done: number;
  /** Out of how many. */
  planned: number;
};

export type DayBarsAmount = {
  /** The day as text, such as 2027-01-04, or a month, such as 2026-12. */
  day: string;
  /** How much there was of it in the day or month, in any unit, such as minutes. */
  amount: number;
  /** How the amount reads, such as "8h 05" or "33%". An amount of 0 reads as an en dash instead. */
  text: string;
};

export type DayBarsProps = {
  /**
   * What is counted, such as "Tasks done out of tasks planned" or "Hours worked".
   * Only a screen reader hears it.
   */
  label: string;
  /**
   * The days to compare, in order, all done out of planned or all one amount. At
   * least one. Or the months, all one amount. Never days and months together.
   */
  days: DayBarsDay[] | DayBarsAmount[];
  /**
   * The day to mark as today, as text, or the month to mark, which need not be the
   * current one. Without it, or when it isn't among the days, none is.
   */
  today?: string;
  /**
   * `small` has lower bars, with the weekday under each and no date, or the first
   * letter of the month below 768px. Done out of planned shows no counts there, and
   * one amount still shows its text.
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

/** Whether a period is a month, such as 2026-12, and not a day. */
const isMonth = (day: string) => /^\d{4}-\d{2}$/.test(day);

/** A day without its year, "Mon 4 Jan", or a month with it, "Dec 2026". */
function nameOf(day: string): string {
  if (isMonth(day)) {
    const [month = "", year] = showMonth(`${day}-01`).split(" ");
    return `${month.slice(0, 3)} ${year}`;
  }
  // The year is left out when it is that of the second day.
  return showDay(day, day);
}

/** What shows of a day's or month's name at every width, and what follows it from 768px. */
function labelOf(day: string, size: "default" | "small"): { short: string; rest: string } {
  const [first = "", date] = nameOf(day).split(" ");
  if (isMonth(day)) {
    return size === "small"
      ? { short: first.slice(0, 1), rest: first.slice(1) }
      : { short: first, rest: "" };
  }
  return { short: first, rest: size === "small" ? "" : ` ${date}` };
}

/** The space between the bars. */
function gapOf(days: DayBarsProps["days"], size: "default" | "small"): string {
  if (size === "default" || !days.some(isAmount)) {
    return "gap-1.5 md:gap-3";
  }
  // Small ones of one amount stand closer: twelve months so that they fit on a
  // phone, and days so that "8h 05" fits under each in a side column.
  return days.some(({ day }) => isMonth(day)) ? "gap-0.5 md:gap-1.5" : "gap-1";
}

/**
 * One bar per day, each as tall as its day against the tallest one. It shows done
 * out of planned, and is full when everything planned, or more, was done. Or it
 * shows one amount, with nothing behind it. A month in place of a day has one amount.
 */
export function DayBars({ label, days, today, size = "default", className }: DayBarsProps) {
  const tallest = Math.max(...days.map(sizeOf));
  const heard = days.map((each) => {
    const mark = isMonth(each.day) ? " marked" : " today";
    return `${nameOf(each.day)} ${heardOf(each)}${each.day === today ? mark : ""}`;
  });

  return (
    // A screen reader hears the label in place of everything inside.
    <div
      data-slot="day-bars"
      role="img"
      aria-label={`${label}: ${heard.join(", ")}`}
      className={cn("grid auto-cols-fr grid-flow-col", gapOf(days, size), className)}
    >
      {days.map((each) => {
        const { day } = each;
        const { short, rest } = labelOf(day, size);
        const isToday = day === today;
        const height = percent(sizeOf(each), tallest);
        const smallText = cn(
          "text-xs",
          isToday ? "font-medium text-foreground" : "text-muted-foreground",
          // Twelve small months have the least room on a phone, so their letters stand closer.
          size === "small" && isMonth(day) && "max-md:tracking-[-0.03em]",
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
              {short}
              {rest && <span className="hidden md:inline">{rest}</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
