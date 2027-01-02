import { countContributors, type Day, stressRange, type WeeklySnapshot } from "@enzo/shared";
import {
  DayBars,
  type Fact,
  FactColumns,
  FactList,
  Figure,
  FrozenRecord,
  FrozenRecordTitle,
} from "@enzo/ui";
import { useQuery } from "@tanstack/react-query";
import { isSettingOn, settingQueries } from "../api/settings.ts";
import { dayAndTime, shortDay, slipBetween, weekdayDay } from "../days.ts";
import { weekMinutes, workedText } from "../workTime.ts";
import { StressSummary } from "./StressSummary.tsx";
import { HoursBar, HoursByDay } from "./WorkHours.tsx";

type Content = WeeklySnapshot["content"];

/** What a deliverable's work came to. One with no task done was only finished. */
function workDone(tasksDone: number): string {
  if (tasksDone === 0) {
    return "Finished";
  }
  return `${tasksDone} ${tasksDone === 1 ? "task" : "tasks"} done`;
}

/** How a deliverable fell behind: it became overdue, its due date was moved later, or both. */
function slippedFact(slipped: Content["deliverablesSlipped"][number], today: Day): Fact {
  const { id, title, dueDateMoved: moved, becameOverdueOn } = slipped;
  const overdue = becameOverdueOn && `Became overdue ${weekdayDay(becameOverdueOn, today)}`;
  const due = moved && `Due ${shortDay(moved.from, today)} to ${shortDay(moved.to, today)}`;
  return {
    id,
    name: title,
    detail: [overdue, due].filter(Boolean).join(" · "),
    slip: moved ? slipBetween(moved.from, moved.to) : undefined,
  };
}

/** The section with a bar for each day. */
function TasksByDay({ days, today }: { days: Content["days"]; today: Day }) {
  return (
    <>
      <FrozenRecordTitle>Tasks by day</FrozenRecordTitle>
      <DayBars label="Tasks done out of tasks planned" days={days} today={today} />
    </>
  );
}

type WorkProps = { work: NonNullable<WeeklySnapshot["work"]>; name: string; today: Day };

/** The section with the hours worked, in all and on each day, beside the week's target if it had one. */
function Work({ work, name, today }: WorkProps) {
  const { hoursTarget } = work;
  const { days, total } = weekMinutes(work);
  return (
    <>
      <FrozenRecordTitle>Work</FrozenRecordTitle>
      <Figure
        value={workedText(total, hoursTarget)}
        label={hoursTarget === null ? "worked this week" : "worked against the weekly target"}
      />
      {hoursTarget === null ? null : (
        <HoursBar label={`Hours worked, ${name}`} minutes={total} hoursTarget={hoursTarget} />
      )}
      <HoursByDay days={days} today={today} />
    </>
  );
}

type Ratings = NonNullable<WeeklySnapshot["work"]>["ratings"];

/** The section with the stress check-ins: how many, their levels, and what they named. */
function Stress({ ratings }: { ratings: Ratings }) {
  return (
    <>
      <FrozenRecordTitle>Stress</FrozenRecordTitle>
      <StressSummary {...stressRange(ratings)} contributors={countContributors(ratings)} />
    </>
  );
}

export type WeeklyRecordProps = {
  snapshot: WeeklySnapshot;
  /** The week in words, such as "4 to 10 Jan". */
  name: string;
  today: Day;
};

/** How one week stood, or stands so far. There is nothing in it to press. */
export function WeeklyRecord({ snapshot, name, today }: WeeklyRecordProps) {
  const { counts, days, deliverablesFinished, deliverablesMovedForward, deliverablesSlipped } =
    snapshot.content;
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
          eyebrow={`Weekly snapshot · ${name}`}
          value={counts.planned === 0 ? "–" : `${counts.done} of ${counts.planned}`}
          label="tasks done"
        />
      }
    >
      <TasksByDay days={days} today={today} />
      <FactColumns>
        <FactList
          title="Deliverables finished"
          facts={deliverablesFinished.map(({ id, title, finishedOn }) => ({
            // One finished again on another day is there for each.
            id: `${id} ${finishedOn}`,
            name: title,
            detail: weekdayDay(finishedOn, today),
          }))}
          empty="– No deliverables finished"
        />
        <FactList
          title="Moved forward"
          facts={deliverablesMovedForward.map(({ id, title, tasksDone }) => ({
            id,
            name: title,
            detail: workDone(tasksDone),
          }))}
          empty="– No deliverables moved forward"
        />
        <FactList
          title="Slipped"
          facts={deliverablesSlipped.map((slipped) => slippedFact(slipped, today))}
          empty="– No deliverables slipped"
        />
      </FactColumns>
      {/* Both decided here, since a child that shows nothing would still get a section's padding. */}
      {snapshot.work && isSettingOn(settings, "show-work") ? (
        <Work work={snapshot.work} name={name} today={today} />
      ) : null}
      {snapshot.work?.ratings.length && isSettingOn(settings, "show-mentals") ? (
        <Stress ratings={snapshot.work.ratings} />
      ) : null}
    </FrozenRecord>
  );
}
