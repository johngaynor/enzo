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
import { useEffect, useRef } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import { snapshotQueries } from "../api/snapshots.ts";
import { type TaskCheckOff, taskQueries, useCompleteTask, useReopenTask } from "../api/tasks.ts";
import { dayAndTime, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { CardFailures, useCardFailures } from "./cardFailures.tsx";
import { useTaskMenu } from "./useTaskMenu.tsx";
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
 * Yesterday's tasks as that day sees them, to check off, edit, move or delete, with
 * its counts so far at the side, until the server says that the day is frozen.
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

  // The screen shows one card at a time, and each says what failed. A failure is kept by the
  // day it was for: at midnight the screen moves on to the next, whose card says nothing of it.
  const { addFailure, failuresIn, clearFailures } = useCardFailures<Day | null>();
  const failures = <CardFailures failures={failuresIn(yesterday)} frozen={!isOpen} />;
  const addCheckFailure = (
    error: Error,
    { task, day }: TaskCheckOff,
    did: "checked off" | "reopened",
  ) =>
    addFailure(
      day,
      writeFailed(error, task.title, did),
      writeFailed(error, task.title, did, "daily snapshot"),
    );
  const complete = useCompleteTask({
    onFailed: (error, input) => addCheckFailure(error, input, "checked off"),
  });
  const reopen = useReopenTask({
    onFailed: (error, input) => addCheckFailure(error, input, "reopened"),
  });
  // The day that showed at the last write from the menu, which isn't told of it.
  const menuDay = useRef(yesterday);
  const { menuOf, dialogs } = useTaskMenu({
    today,
    deliverables,
    frozen: !isOpen,
    onWrite: () => {
      clearFailures();
      menuDay.current = yesterday;
    },
    onFailed: (line) => addFailure(menuDay.current, line),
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
            before={
              <Checkbox
                label={task.title}
                checked={task.state === "done"}
                disabled={task.state === "moved"}
                onCheckedChange={(checked) => {
                  clearFailures();
                  (checked ? complete : reopen).mutate({ task, day: yesterday, today });
                }}
              />
            }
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
