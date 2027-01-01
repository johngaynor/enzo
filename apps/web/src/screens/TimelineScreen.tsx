import {
  type Day,
  type DeliverableWithState,
  dayOf,
  type GoalWithStatus,
  type Period,
  periodAfter,
  periodBefore,
  periodOf,
} from "@enzo/shared";
import {
  buttonVariants,
  Card,
  EmptyState,
  PageHeader,
  StatusLabel,
  Stepper,
  Tabs,
  type TabsOption,
  Timeline,
  type TimelineProps,
  Toolbar,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries } from "../api/goals.ts";
import { firstTimelineDay, lastTimelineDay, monthAndYear, monthRange, quarterOf } from "../days.ts";
import { useNow } from "../useNow.ts";
import { paces, states } from "./statuses.ts";

const route = getRouteApi("/timeline");

type Scale = "month" | "quarter";

const scales: TabsOption<Scale>[] = [
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
];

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

function deliverableRow(deliverable: DeliverableWithState): Row {
  const { id, title, startDate, dueDate, state, movedFrom } = deliverable;
  return {
    id: `deliverable-${id}`,
    name: (
      <Link to="/deliverables/$deliverableId" params={{ deliverableId: id }}>
        {title}
      </Link>
    ),
    status: <StatusLabel status={states[state]} />,
    level: "item",
    bars: [
      {
        label: title,
        state: states[state],
        start: startDate,
        end: dueDate,
        movedFrom: movedFrom ?? undefined,
        link: <Link to="/deliverables/$deliverableId" params={{ deliverableId: id }} />,
      },
    ],
  };
}

/** The month or quarter shown, between links to the one before and the one after. None leaves the days it can draw. */
function PeriodStepper({ scale, shown }: { scale: Scale; shown: Period }) {
  const { firstDay, lastDay } = shown;
  const linkTo = ({ firstDay: period }: Period) => (
    <Link from="/timeline" to="/timeline" search={(prev) => ({ ...prev, period })} />
  );

  return (
    <Stepper
      value={scale === "month" ? monthAndYear(firstDay) : monthRange(firstDay, lastDay)}
      before={{
        label: `Show the ${scale} before`,
        link: firstDay > firstTimelineDay ? linkTo(periodBefore(shown)) : undefined,
      }}
      after={{
        label: `Show the ${scale} after`,
        link: lastDay < lastTimelineDay ? linkTo(periodAfter(shown)) : undefined,
      }}
    />
  );
}

/**
 * Every goal that isn't dropped, over its deliverables, by date in the month or
 * quarter that holds the day in the address, or in the current one.
 */
export function TimelineScreen() {
  const { scale, period } = route.useSearch();
  const navigate = useNavigate({ from: "/timeline" });
  const { data: goals, refetch: refetchGoals } = useSuspenseQuery(goalQueries.list());
  const { data: deliverables, refetch: refetchDeliverables } = useSuspenseQuery(
    deliverableQueries.list(),
  );
  const { now } = useNow();
  const today = dayOf(now);
  const asking = useRef({ day: today, left: 0 });

  // The server works out each state and pace for the day it is asked on. So when a day
  // begins while the screen is open, ask again, and once more at the next look at the
  // clock, since the server's own clock can be a moment behind.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `now` is each look at the clock.
  useEffect(() => {
    if (asking.current.day !== today) {
      asking.current = { day: today, left: 2 };
    }
    if (asking.current.left > 0) {
      asking.current.left -= 1;
      void refetchGoals();
      void refetchDeliverables();
    }
  }, [now, today, refetchGoals, refetchDeliverables]);

  const shown = periodOf(scale === "month" ? "monthly" : "quarterly", period ?? today);
  const { firstDay, lastDay } = shown;
  const rows = goals
    .filter(({ status }) => status !== "dropped")
    .flatMap((goal) => [
      goalRow(goal, firstDay),
      ...deliverables.filter(({ goalId }) => goalId === goal.id).map(deliverableRow),
    ]);

  return (
    <>
      <PageHeader
        title="Timeline"
        eyebrow={quarterOf(firstDay)}
        actions={
          <Link
            from="/timeline"
            to="/timeline"
            search={(prev) => ({ ...prev, period: undefined })}
            // Without `exact`, the router marks it as the current page in every period.
            activeOptions={{ exact: true }}
            className={buttonVariants()}
          >
            Go to today
          </Link>
        }
      />
      <Toolbar>
        <Tabs
          label="Scale"
          options={scales}
          value={scale}
          onValueChange={(picked) =>
            void navigate({ to: "/timeline", search: (prev) => ({ ...prev, scale: picked }) })
          }
        />
        <PeriodStepper scale={scale} shown={shown} />
      </Toolbar>
      <Card>
        {rows.length > 0 ? (
          <Timeline
            label="Goals and deliverables by date"
            heading="Goals and deliverables"
            from={firstDay}
            to={lastDay}
            scale={scale === "month" ? "weeks" : "months"}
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
