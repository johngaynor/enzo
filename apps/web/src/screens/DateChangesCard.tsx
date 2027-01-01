import type { Day, DeliverableDateChange, GoalDateChange } from "@enzo/shared";
import { Card, DateChangeRow, EmptyState, List } from "@enzo/ui";
import { momentWithYear, shortDay, slipBetween } from "../days.ts";

type DateChangesCardProps = {
  /** Which date it is, as a sentence starts with it. */
  date: "Target date" | "Due date";
  /** Each change, in the order they are shown. */
  changes: (GoalDateChange | DeliverableDateChange)[];
  today: Day;
};

/** How the date of a goal or a deliverable has moved. */
export function DateChangesCard({ date, changes, today }: DateChangesCardProps) {
  return (
    <Card title="Date changes">
      {changes.length > 0 ? (
        <List>
          {changes.map(({ id, oldDate, newDate, changedAt }) => (
            <DateChangeRow
              key={id}
              text={`${date} moved from ${shortDay(oldDate, today)} to ${shortDay(newDate, today)}.`}
              slip={slipBetween(oldDate, newDate)}
              time={`Changed ${momentWithYear(new Date(changedAt))}`}
            />
          ))}
        </List>
      ) : (
        <EmptyState>{`The ${date.toLowerCase()} has not moved.`}</EmptyState>
      )}
    </Card>
  );
}
