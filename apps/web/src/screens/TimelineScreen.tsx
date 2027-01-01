import {
  type Day,
  type DeliverableWithState,
  dayOf,
  type GoalWithStatus,
  periodOf,
} from "@enzo/shared";
import { Card, EmptyState, PageHeader, StatusLabel, Timeline, type TimelineProps } from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries } from "../api/goals.ts";
import { quarterOf } from "../days.ts";
import { paces, states } from "./statuses.ts";

const route = getRouteApi("/timeline");

type Row = TimelineProps["rows"][number];

/** The status to show for a goal: its pace while it is active, and how it ended after that. */
function statusOf({ status, pace }: GoalWithStatus) {
  return status === "active" ? pace && paces[pace] : status;
}

/** The row that heads a goal's deliverables, with a line from the first day shown to its target date. */
function goalRow(goal: GoalWithStatus, firstDay: Day): Row {
  const { id, title, targetDate } = goal;
  const status = statusOf(goal);
  return {
    // A goal and a deliverable can have the same number.
    id: `goal-${id}`,
    name: (
      <Link to="/goals/$goalId" params={{ goalId: id }}>
        {title}
      </Link>
    ),
    status: status && <StatusLabel status={status} />,
    level: "group",
    target: targetDate,
    // Days are text with the year first, so they compare as they are. A bar may not end before it starts.
    bars: targetDate < firstDay ? [] : [{ label: title, start: firstDay, end: targetDate }],
  };
}

function deliverableRow({ id, title, startDate, dueDate, state }: DeliverableWithState): Row {
  return {
    id: `deliverable-${id}`,
    name: (
      <Link to="/deliverables/$deliverableId" params={{ deliverableId: id }}>
        {title}
      </Link>
    ),
    status: <StatusLabel status={states[state]} />,
    level: "item",
    bars: [{ label: title, state: states[state], start: startDate, end: dueDate }],
  };
}

/** Every goal that isn't dropped, over its deliverables, by date in the quarter it is now. */
export function TimelineScreen() {
  const { data: goals } = useSuspenseQuery(goalQueries.list());
  const { data: deliverables } = useSuspenseQuery(deliverableQueries.list());
  const now = route.useRouteContext({ select: (context) => context.now })();
  const today = dayOf(now);
  const { firstDay, lastDay } = periodOf("quarterly", today);
  const rows = goals
    .filter(({ status }) => status !== "dropped")
    .flatMap((goal) => [
      goalRow(goal, firstDay),
      ...deliverables.filter(({ goalId }) => goalId === goal.id).map(deliverableRow),
    ]);

  return (
    <>
      <PageHeader title="Timeline" eyebrow={quarterOf(now)} />
      <Card>
        {rows.length > 0 ? (
          <Timeline
            label="Goals and deliverables by date"
            heading="Goals and deliverables"
            from={firstDay}
            to={lastDay}
            today={today}
            rows={rows}
          />
        ) : (
          <EmptyState>No goals to show.</EmptyState>
        )}
      </Card>
    </>
  );
}
