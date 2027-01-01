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
  Note,
  PageHeader,
} from "@enzo/ui";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import { snapshotQueries } from "../api/snapshots.ts";
import { taskQueries, useCompleteTask, useReopenTask } from "../api/tasks.ts";
import { dayAndTime, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { CardFailures } from "./CardFailures.tsx";
import { writeFailed } from "./writeFailed.ts";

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

/** A check-off or a reopening that failed, the title of its task, and the day whose list it was pressed on. */
type Failure = {
  error: Error;
  title: string;
  done: "checked off" | "reopened";
  day: Day | null;
};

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
 * Yesterday's tasks as that day sees them, to check off, with its counts so far at
 * the side, until the server says that the day is frozen.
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

  // Why each write since the last press failed. Several can wait, and each may be refused.
  const [failures, setFailures] = useState<Failure[]>([]);
  const addFailure = (failure: Failure) => setFailures((others) => [...others, failure]);
  const complete = useCompleteTask({
    onFailed: (error, { task, day }) =>
      addFailure({ error, title: task.title, done: "checked off", day }),
  });
  const reopen = useReopenTask({
    onFailed: (error, { task, day }) =>
      addFailure({ error, title: task.title, done: "reopened", day }),
  });
  // Worded for what shows now, since the day can freeze after a write failed. Each line is there once.
  // At midnight the screen moves on to the next day, whose list and snapshot say nothing of these writes.
  const place = isOpen ? "list" : "daily snapshot";
  const lines = failures
    .filter(({ day }) => day === yesterday)
    .map(({ error, title, done }) => writeFailed(error, title, done, place));
  const cardFailures = <CardFailures lines={[...new Set(lines)]} />;

  let content = (
    <Card title="Tasks" caption={`${done} of ${tasks.length} done`}>
      {cardFailures}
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
            before={
              <Checkbox
                label={task.title}
                checked={task.state === "done"}
                disabled={task.state === "moved"}
                onCheckedChange={(checked) => {
                  setFailures([]);
                  (checked ? complete : reopen).mutate({ task, day: yesterday, today });
                }}
              />
            }
          />
        ))}
      </List>
    </Card>
  );
  if (!isOpen) {
    content = (
      <Card>
        {cardFailures}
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
        {cardFailures}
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
      <Columns side={soFar && <SoFarCard snapshot={soFar} today={today} />}>
        {isOpen && tasks.length > 0 ? (
          <Note>
            {`Yesterday stays open until 12:00 today, then it is frozen. A task checked off here counts for ${weekdayDay(yesterday, today)} and leaves today's list.`}
          </Note>
        ) : null}
        {content}
      </Columns>
    </>
  );
}
