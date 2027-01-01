import {
  type DailySnapshot,
  type Day,
  type DayTask,
  dayBefore,
  dayOf,
  isDayOpen,
} from "@enzo/shared";
import {
  buttonVariants,
  Card,
  CardBody,
  Checkbox,
  ChevronRight,
  Columns,
  CountList,
  EmptyState,
  FrozenMark,
  List,
  ListRow,
  PageHeader,
} from "@enzo/ui";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import { snapshotQueries } from "../api/snapshots.ts";
import { taskQueries } from "../api/tasks.ts";
import { dayAndTime, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { CardFailures, useCardFailures } from "./cardFailures.tsx";
import { useTaskMenu } from "./useTaskMenu.tsx";

/** Where a task on yesterday's list is now, or nothing when it is on no other. */
function whereNow({ state, day }: DayTask, yesterday: Day, today: Day): string | undefined {
  if (state === "moved") {
    return `Moved to ${day === null ? "unplanned" : weekdayDay(day, today)}`;
  }
  if (state === "done" || day === yesterday) {
    return undefined;
  }
  if (day === null) {
    return "Also in Unplanned";
  }
  return day === today ? "Also on today's list" : `Also on the list for ${weekdayDay(day, today)}`;
}

/** How yesterday stands so far, and when it freezes. */
function SoFarCard({ snapshot, today }: { snapshot: DailySnapshot; today: Day }) {
  const { counts } = snapshot.content;

  return (
    <Card title={`${weekdayDay(snapshot.periodStart, today)} so far`} caption={<FrozenMark />}>
      <CardBody>
        <CountList
          counts={[
            { label: "Tasks planned", count: counts.planned },
            { label: "Tasks done", count: counts.done },
            { label: `Carried over to ${weekdayDay(today, today)}`, count: counts.carriedOver },
            { label: "Deliverables finished", count: counts.deliverablesFinished },
          ]}
          caption={`Freezes ${dayAndTime(new Date(snapshot.freezesAt), today)}.`}
        />
      </CardBody>
    </Card>
  );
}

/**
 * Yesterday's tasks as that day sees them, to edit, move or delete, with its
 * counts so far at the side, until the server says that the day is frozen.
 */
export function YesterdayScreen() {
  const { now } = useNow();
  const today = dayOf(now);
  const yesterday = dayBefore(today);
  const { data: list, refetch } = useSuspenseQuery(taskQueries.seenOn(yesterday));
  const { data: deliverables } = useSuspenseQuery(deliverableQueries.list());
  const counts = useQuery(snapshotQueries.daily(yesterday));
  const deliverableTitles = new Map(deliverables.map(({ id, title }) => [id, title]));
  const { isOpen, tasks } = list;
  const done = tasks.filter(({ state }) => state === "done").length;

  // While the screen is open, the day can freeze. Ask again each minute from
  // noon until the answer says so.
  useEffect(() => {
    if (isOpen && !isDayOpen(yesterday, now)) {
      void refetch();
    }
  }, [isOpen, yesterday, now, refetch]);

  // The screen shows one card at a time, and each says what failed.
  const { addFailure, failuresIn, clearFailures } = useCardFailures<"tasks">();
  const failures = <CardFailures failures={failuresIn("tasks")} />;
  const { menuOf, dialogs } = useTaskMenu({
    today,
    deliverables,
    frozen: !isOpen,
    onWrite: clearFailures,
    onFailed: (line) => addFailure("tasks", line),
  });

  let content = (
    <Card title="Tasks" caption={`${done} of ${tasks.length} done`}>
      {failures}
      <List>
        {tasks.map((task) => (
          <ListRow
            key={task.id}
            title={task.title}
            detail={[
              task.deliverableId !== null && deliverableTitles.get(task.deliverableId),
              whereNow(task, yesterday, today),
            ]
              .filter(Boolean)
              .join(" · ")}
            finished={task.state === "done"}
            before={<Checkbox label={task.title} checked={task.state === "done"} disabled />}
            after={menuOf(task)}
          />
        ))}
      </List>
    </Card>
  );
  if (!isOpen) {
    content = (
      <Card>
        {failures}
        <EmptyState
          action={
            <Link
              to="/snapshots"
              search={{ kind: "daily", period: yesterday }}
              className={buttonVariants()}
            >
              Open daily snapshot
            </Link>
          }
        >
          Yesterday is frozen. Nothing here can be changed.
        </EmptyState>
      </Card>
    );
  } else if (tasks.length === 0) {
    content = (
      <Card>
        {failures}
        <EmptyState>No tasks planned for yesterday.</EmptyState>
      </Card>
    );
  }

  // After a failed read the query still holds the old counts, so go by its status.
  const soFar = isOpen && counts.isSuccess && !counts.data?.isFrozen ? counts.data : null;

  return (
    <>
      <PageHeader
        title="Yesterday"
        eyebrow={
          <>
            <Link to="/">Today</Link>
            <ChevronRight />
            {weekdayDay(yesterday, today)}
          </>
        }
        actions={
          <Link to="/" className={buttonVariants()}>
            Go to today
            <ChevronRight />
          </Link>
        }
      />
      {dialogs}
      {soFar ? (
        <Columns side={<SoFarCard snapshot={soFar} today={today} />}>{content}</Columns>
      ) : (
        content
      )}
    </>
  );
}
