import type { Day } from "@enzo/shared";
import { DayBars, ProgressBar } from "@enzo/ui";
import { dayLengthText, targetBarEnd, type weekMinutes, workedText } from "../workTime.ts";

export type HoursBarProps = { label: string; minutes: number; hoursTarget: number };

/** What was worked in a week, as a bar with a mark at its target. */
export function HoursBar({ label, minutes, hoursTarget }: HoursBarProps) {
  return (
    <ProgressBar
      label={label}
      done={minutes}
      target={hoursTarget * 60}
      total={targetBarEnd(hoursTarget) * 60}
      valueText={workedText(minutes, hoursTarget)}
    />
  );
}

export type HoursByDayProps = { days: ReturnType<typeof weekMinutes>["days"]; today: Day };

/** What was worked on each day of a week, as small bars with the hours under each. */
export function HoursByDay({ days, today }: HoursByDayProps) {
  return (
    <DayBars
      size="small"
      label="Hours worked"
      days={days.map(({ day, minutes }) => ({
        day,
        amount: minutes,
        text: dayLengthText(minutes),
      }))}
      today={today}
    />
  );
}
