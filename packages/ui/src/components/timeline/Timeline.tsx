import type { ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { daysBetween, monthsIn, showDay } from "../date-picker/days.ts";

type TimelineState = "upcoming" | "in-progress" | "overdue" | "finished";

type TimelineBar = {
  /** What runs, such as "Complete a 10-mile run". Only a screen reader hears it. */
  label: string;
  /** Its first day, such as "2027-01-04". */
  start: string;
  /** Its last day, which the bar covers too. It is never before `start`. */
  end: string;
  /** Leave it out for a thin line, such as the span of a row whose level is "group". */
  state?: TimelineState;
  /** The day it was due before its due date moved, such as "2027-02-07". */
  movedFrom?: string;
};

type TimelineRow = {
  /** No two rows share one. */
  id: string;
  /** Text or a link, on one line. */
  name: ReactNode;
  /** What state the row is in, such as a `StatusLabel`. The phone hides it. */
  status?: ReactNode;
  bars: TimelineBar[];
  /** The day it is meant to be reached, such as "2027-03-28". It is marked when it is in the range. */
  target?: string;
  /** "group" for the heading of the rows under it, and "item" for each of those. It is only a look. */
  level?: "group" | "item";
};

export type TimelineProps = {
  /** What the timeline shows, such as "Goals and deliverables by date". Only a screen reader hears it. */
  label: string;
  /** The text over the names, such as "Goals and deliverables". */
  heading: string;
  /** The first day of the range, such as "2027-01-01". */
  from: string;
  /** The last day of the range, which is drawn too. It is never before `from`. */
  to: string;
  /** The day it is now. It is marked when it is in the range. */
  today: string;
  rows: TimelineRow[];
};

/** Each state's word and how its bar looks, in the legend's order. RULES.md says what they mean. */
const looks: Record<TimelineState, { word: string; look: string }> = {
  finished: { word: "Finished", look: "bg-mark-muted" },
  "in-progress": { word: "In progress", look: "bg-brand" },
  overdue: { word: "Overdue", look: "bg-state-off-track" },
  upcoming: { word: "Upcoming", look: "border border-input" },
};

/** The diamond of a target date, on its row and in the legend: a 9px square on its corner. */
const targetLook = "size-2.25 rotate-45 bg-foreground";

/** A month with fewer days than this in the range is too narrow for its name. */
const LEAST_DAYS_FOR_NAME = 7;

/** The column of names, in the head and in each row. The layer over the tracks starts where it ends. */
const nameColumn = "flex w-44 shrink-0 items-center gap-2 pr-3 pl-3 md:w-70 md:pl-4";

/** What a screen reader hears for a bar, with its real days even where the bar is cut. */
function describeBar({ label, state, start, end, movedFrom }: TimelineBar, today: string): string {
  const days =
    start === end ? showDay(start, today) : `${showDay(start, today)} to ${showDay(end, today)}`;
  const word = state ? [looks[state].word.toLowerCase()] : [];
  const moved = movedFrom && movedFrom !== end ? [`moved from ${showDay(movedFrom, today)}`] : [];
  return [label, ...word, days, ...moved].join(", ");
}

/**
 * Rows of bars under a scale of months, with today marked and a legend below.
 * It is as wide as what it sits in, and scrolls sideways inside itself when that
 * is too narrow. The caller makes sure that the days are real and in order.
 */
export function Timeline({ label, heading, from, to, today, rows }: TimelineProps) {
  const length = daysBetween(from, to) + 1;
  const percent = (days: number) => `${(days / length) * 100}%`;
  const months = monthsIn(from, to);

  // Days are text with the year first, so they compare as they are.
  const showsToday = today >= from && today <= to;
  // The middle of today.
  const todayAt = daysBetween(from, today) + 0.5;
  // In the last fifth, today's day would be cut at the edge if it stood on the right.
  const isLate = todayAt / length > 0.8;

  const isInRange = (bar: TimelineBar) => bar.end >= from && bar.start <= to;
  const keyOf = (bar: TimelineBar) => `${bar.label} ${bar.state} ${bar.start} ${bar.end}`;

  /** The day to mark as the one a bar moved from, when there is one to mark. */
  const movedDayOf = (bar: TimelineBar) => {
    const day = bar.movedFrom;
    return day && day !== bar.end && day >= from && day <= to && isInRange(bar) ? day : undefined;
  };
  const showsMoved = rows.some(({ bars }) => bars.some(movedDayOf));

  const drawMovedDay = (bar: TimelineBar) => {
    const day = movedDayOf(bar);
    return day ? (
      <span
        key={keyOf(bar)}
        data-slot="timeline-moved-from"
        aria-hidden="true"
        // It ends where the day ends, so that one on the last day makes nothing scroll.
        className="absolute top-1/2 -ml-0.5 h-5 w-0.5 -translate-y-1/2 bg-foreground"
        style={{ left: percent(daysBetween(from, day) + 1) }}
      />
    ) : null;
  };

  const drawBar = (bar: TimelineBar) => {
    if (!isInRange(bar)) {
      return null;
    }
    const cutStart = bar.start < from;
    const cutEnd = bar.end > to;
    const left = cutStart ? 0 : daysBetween(from, bar.start);
    const right = cutEnd ? length : daysBetween(from, bar.end) + 1;
    return (
      <span
        key={keyOf(bar)}
        data-slot="timeline-bar"
        role="img"
        aria-label={describeBar(bar, today)}
        className={cn(
          "absolute top-1/2 -translate-y-1/2",
          bar.state
            ? [
                "h-3 rounded-sm",
                looks[bar.state].look,
                cutStart && "rounded-l-none",
                cutEnd && "rounded-r-none",
              ]
            : "h-0.5 bg-tick",
        )}
        style={{ left: percent(left), width: percent(right - left) }}
      />
    );
  };

  const drawTarget = (target: string) => {
    if (target < from || target > to) {
      return null;
    }
    // The end of the day, which for the last one is the edge itself. The turned square
    // is 12.73px wide, so it stays 6.4px from the edge, where half of it would be cut.
    const end = percent(daysBetween(from, target) + 1);
    return (
      <span
        data-slot="timeline-target"
        role="img"
        aria-label={`Target date, ${showDay(target, today)}`}
        className={cn("absolute top-1/2 -translate-x-1/2 -translate-y-1/2", targetLook)}
        style={{ left: `min(${end}, 100% - var(--spacing) * 1.6)` }}
      />
    );
  };

  return (
    <div data-slot="timeline" className="w-full min-w-0">
      <section
        data-slot="timeline-region"
        aria-label={label}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls, so the keyboard has to reach it.
        tabIndex={0}
        className={cn(
          "relative overflow-x-auto outline-none",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        )}
      >
        <div data-slot="timeline-content" className="min-w-190 md:min-w-220">
          <div className="flex border-b text-xs text-muted-foreground">
            <div className={cn(nameColumn, "py-2")}>{heading}</div>
            <div className="flex min-w-0 flex-1">
              {months.map(({ month, name, days }) => (
                <div
                  key={month}
                  data-slot="timeline-month"
                  className="min-w-0 shrink-0 border-l font-medium"
                  style={{ width: percent(days) }}
                >
                  {days >= LEAST_DAYS_FOR_NAME ? (
                    <span className="block truncate p-2">{name}</span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          <div className="relative py-1">
            {/* Under the rows, so that the bars lie over the lines. */}
            <div className="pointer-events-none absolute inset-y-0 right-0 left-44 flex md:left-70">
              {months.map(({ month, days }) => (
                <div
                  key={month}
                  data-slot="timeline-month-line"
                  className="shrink-0 border-l"
                  style={{ width: percent(days) }}
                />
              ))}
              {showsToday ? (
                <>
                  <div
                    data-slot="timeline-today"
                    className="absolute inset-y-0 -ml-px w-0.5 bg-needle"
                    style={{ left: percent(todayAt) }}
                  />
                  <div
                    data-slot="timeline-today-day"
                    className={cn(
                      "absolute top-2 bg-card px-1.5 text-xs font-medium whitespace-nowrap",
                      isLate ? "mr-0.5" : "ml-0.5",
                    )}
                    style={
                      isLate ? { right: percent(length - todayAt) } : { left: percent(todayAt) }
                    }
                  >
                    <span className="sr-only">Today, </span>
                    {showDay(today, today)}
                  </div>
                </>
              ) : null}
            </div>

            {/* Room for today's day, which no bar covers. It stays when today is outside. */}
            <div className="h-6" />
            <ul>
              {rows.map(({ id, name, status, bars, target, level }) => (
                <li
                  key={id}
                  data-slot="timeline-row"
                  className={cn(
                    "flex h-(--row-h) items-center pointer-coarse:min-h-11",
                    level === "group" && "mt-2",
                  )}
                >
                  <div
                    data-slot="timeline-name-column"
                    className={cn(nameColumn, level === "item" && "pl-5 md:pl-7")}
                  >
                    {/* The text is what is cut, never this box, which would cut a link's ring too. */}
                    <div
                      data-slot="timeline-name"
                      className={cn(
                        "min-w-0 text-ui",
                        level === "group" && "font-semibold",
                        "[&>a]:block [&>a]:truncate [&>a]:outline-none [&>a]:hover:underline [&>a]:hover:underline-offset-3",
                        "[&>a]:focus-visible:ring-2 [&>a]:focus-visible:ring-ring [&>a]:focus-visible:ring-offset-2 [&>a]:focus-visible:ring-offset-background",
                        "pointer-coarse:[&>a]:min-h-11 pointer-coarse:[&>a]:leading-11",
                      )}
                    >
                      {typeof name === "string" ? (
                        <span className="block truncate">{name}</span>
                      ) : (
                        name
                      )}
                    </div>
                    {status ? (
                      <div data-slot="timeline-status" className="hidden shrink-0 md:block">
                        {status}
                      </div>
                    ) : null}
                  </div>
                  <div className="relative min-w-0 flex-1 self-stretch">
                    {bars.map(drawBar)}
                    {/* After every bar, so that none covers a mark. */}
                    {bars.map(drawMovedDay)}
                    {target ? drawTarget(target) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <ul
        data-slot="timeline-legend"
        className="flex flex-wrap gap-4 border-t px-4 py-3 text-xs text-muted-foreground"
      >
        {Object.values(looks).map(({ word, look }) => (
          <li key={word} data-slot="timeline-legend-item" className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("h-3 w-5 rounded-sm", look)} />
            {word}
          </li>
        ))}
        {rows.some(({ target }) => target) ? (
          <li data-slot="timeline-legend-item" className="flex items-center gap-1.5">
            <span aria-hidden="true" className={targetLook} />
            Target date
          </li>
        ) : null}
        <li data-slot="timeline-legend-item" className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-3.5 w-0.5 bg-needle" />
          Today
        </li>
        {showsMoved ? (
          <li data-slot="timeline-legend-item" className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3.5 w-0.5 bg-foreground" />
            Due date before it moved
          </li>
        ) : null}
      </ul>
    </div>
  );
}
