import type { Day, GoalProgress, MonthlySnapshot } from "@enzo/shared";
import {
  FactColumns,
  FactList,
  Figure,
  FrozenRecord,
  FrozenRecordTitle,
  StatusLabel,
  Table,
} from "@enzo/ui";
import { dayAndTime, shortDay, slipBetween } from "../days.ts";
import { statusOf } from "./statuses.ts";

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

const progressOrDash = ({ finished, total }: GoalProgress) =>
  total === 0 ? "–" : `${finished}/${total}`;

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
    </FrozenRecord>
  );
}
