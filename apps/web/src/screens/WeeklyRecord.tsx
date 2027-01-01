import type { Day, WeeklySnapshot } from "@enzo/shared";
import {
  DayBars,
  type Fact,
  FactColumns,
  FactList,
  Figure,
  FrozenRecord,
  FrozenRecordTitle,
} from "@enzo/ui";
import { dayAndTime, shortDay, slipBetween, weekdayDay } from "../days.ts";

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
    </FrozenRecord>
  );
}
