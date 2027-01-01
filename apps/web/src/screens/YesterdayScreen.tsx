import { type Day, type DayTask, dayBefore, dayOf, isDayOpen } from "@enzo/shared";
import {
  buttonVariants,
  Card,
  Checkbox,
  ChevronRight,
  EmptyState,
  List,
  ListRow,
  Note,
  PageHeader,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import { taskQueries, useCompleteTask, useReopenTask } from "../api/tasks.ts";
import { weekdayDay } from "../days.ts";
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

/** Yesterday's tasks as that day sees them, to check off, until the server says that the day is frozen. */
export function YesterdayScreen() {
  const { now } = useNow();
  const today = dayOf(now);
  const yesterday = dayBefore(today);
  const { data: list, refetch } = useSuspenseQuery(taskQueries.seenOn(yesterday));
  const { data: deliverables } = useSuspenseQuery(deliverableQueries.list());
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
  const [failures, setFailures] = useState<string[]>([]);
  const addFailure = (line: string) =>
    setFailures((others) => (others.includes(line) ? others : [...others, line]));
  const complete = useCompleteTask({
    onFailed: (error, { task }) => addFailure(writeFailed(error, task.title, "checked off")),
  });
  const reopen = useReopenTask({
    onFailed: (error, { task }) => addFailure(writeFailed(error, task.title, "reopened")),
  });

  let content = (
    <Card title="Tasks" caption={`${done} of ${tasks.length} done`}>
      <CardFailures lines={failures} />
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
        <CardFailures lines={failures} />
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
        <CardFailures lines={failures} />
        <EmptyState>No tasks planned for yesterday.</EmptyState>
      </Card>
    );
  }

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
      {isOpen && tasks.length > 0 ? (
        <Note>
          {`Yesterday stays open until 12:00 today, then it is frozen. A task checked off here counts for ${weekdayDay(yesterday, today)} and leaves today's list.`}
        </Note>
      ) : null}
      {content}
    </>
  );
}
