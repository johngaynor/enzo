import type { Day, MonthlySnapshot } from "@enzo/shared";
import {
  AmountRow,
  FactColumns,
  FactList,
  Figure,
  FrozenRecord,
  FrozenRecordTitle,
  List,
  StatusLabel,
  Table,
} from "@enzo/ui";
import { useQuery } from "@tanstack/react-query";
import { isSettingOn, settingQueries } from "../api/settings.ts";
import { dayAndTime, dayRange, shortDay, slipBetween } from "../days.ts";
import { monthMinutes, workedText } from "../workTime.ts";
import { progressOrDash } from "./counts.ts";
import { statusOf } from "./statuses.ts";
import { HoursBar, HoursByDay } from "./WorkHours.tsx";

type Content = MonthlySnapshot["content"];

/** When a deliverable was due, and what became of it once it is finished or its day is over. */
function dueDetail(due: Content["deliverablesDue"][number], today: Day): string {
  const { dueDate, finishedOn } = due;
  const dueOn = `Due ${shortDay(dueDate, today)}`;
  if (finishedOn) {
    return `${dueOn} · Finished ${shortDay(finishedOn, today)}`;
  }
  // Days are text with the year first, so they compare as they are.
  return dueDate < today ? `${dueOn} · Not finished` : dueOn;
}

/** The section with a row for each goal. */
function Goals({ goals, today }: { goals: Content["goals"]; today: Day }) {
  return (
    <>
      <FrozenRecordTitle>Goals</FrozenRecordTitle>
      <Table
        label="Goals and how they stand"
        columns={["Goal", "Progress", "Pace", "Target date"]}
        rows={goals.map((goal) => {
          const status = statusOf(goal);
          return {
            id: goal.id,
            cells: [
              goal.title,
              progressOrDash(goal.progress),
              status ? <StatusLabel key="pace" status={status} /> : "–",
              shortDay(goal.targetDate, today),
            ],
          };
        })}
        empty="– No goals"
      />
    </>
  );
}

/**
 * The section with the hours worked, in all and in each week that has begun. The target is
 * weekly, so only a whole week stands beside one, and the month has none.
 */
function Work({ work, today }: { work: NonNullable<MonthlySnapshot["work"]>; today: Day }) {
  const { weeks, total } = monthMinutes(work, today);
  return (
    <>
      <FrozenRecordTitle>Work</FrozenRecordTitle>
      <Figure value={workedText(total, null)} label="worked this month" />
      <List>
        {weeks.map((week) => {
          const { firstDay, hoursTarget } = week;
          const name = dayRange(firstDay, week.lastDay, today);
          return (
            <AmountRow
              key={firstDay}
              name={name}
              amount={workedText(week.total, hoursTarget)}
              bar={
                hoursTarget === null ? null : (
                  <HoursBar
                    label={`Hours worked, ${name}`}
                    minutes={week.total}
                    hoursTarget={hoursTarget}
                  />
                )
              }
              dayBars={week.isCut ? null : <HoursByDay days={week.days} today={today} />}
            />
          );
        })}
      </List>
    </>
  );
}

export type MonthlyRecordProps = {
  snapshot: MonthlySnapshot;
  /** The month in words, such as "January 2027". */
  name: string;
  today: Day;
};

/** How one month stood, or stands so far. There is nothing in it to press. */
export function MonthlyRecord({ snapshot, name, today }: MonthlyRecordProps) {
  const { counts, deliverablesDue, dueDatesMoved, goals } = snapshot.content;
  const freezing = dayAndTime(new Date(snapshot.freezesAt), today);
  // The loader waits for the settings. When they can't be read, each has its default.
  const { data: settings = [] } = useQuery(settingQueries.list());

  return (
    <FrozenRecord
      frozenAt={snapshot.isFrozen ? freezing : undefined}
      freezesAt={snapshot.isFrozen ? undefined : freezing}
      heading={
        <Figure
          size="large"
          eyebrow={`Monthly snapshot · ${name}`}
          value={counts.due === 0 ? "–" : `${counts.delivered} of ${counts.due}`}
          label="deliverables due this month are delivered"
        />
      }
    >
      <FactColumns>
        <FactList
          title="Due this month"
          facts={deliverablesDue.map((due) => ({
            id: due.id,
            name: due.title,
            detail: dueDetail(due, today),
          }))}
          empty="– No deliverables due"
        />
        <FactList
          title="Moved due dates"
          facts={dueDatesMoved.map(({ id, title, from, to }) => ({
            id,
            name: title,
            detail: `${shortDay(from, today)} to ${shortDay(to, today)}`,
            slip: slipBetween(from, to),
          }))}
          empty="– No due dates moved"
        />
      </FactColumns>
      <Goals goals={goals} today={today} />
      {/* Decided here, since a child that shows nothing would still get a section's padding. */}
      {snapshot.work && isSettingOn(settings, "show-work") ? (
        <Work work={snapshot.work} today={today} />
      ) : null}
    </FrozenRecord>
  );
}
