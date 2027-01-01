import { type Day, dayBefore, dayOf, isDayOpen, type TaskWithHistory } from "@enzo/shared";
import {
  buttonVariants,
  Card,
  CardBody,
  Checkbox,
  ChevronLeft,
  EmptyState,
  ErrorMessage,
  List,
  ListRow,
  PageHeader,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import { UnreachableError } from "../api/http.ts";
import { taskQueries, useCompleteTask, useReopenTask } from "../api/tasks.ts";
import { weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";

/** What a task belongs to and how it got to its day, or nothing when there is none of it to say. */
function detailOf(task: TaskWithHistory, deliverable: string | undefined, today: Day) {
  const { day, movedFrom, carryOverCount } = task;
  const parts = [
    deliverable,
    // A task taken off its day and put back was last moved from that same day.
    movedFrom !== null && movedFrom !== day && `Moved here from ${weekdayDay(movedFrom, today)}`,
    carryOverCount > 0 &&
      `Carried over ${carryOverCount} ${carryOverCount === 1 ? "time" : "times"}`,
  ];
  return parts.filter(Boolean).join(" · ");
}

/** What couldn't be done to a task, and why. */
function writeFailed(error: Error, title: string, done: "checked off" | "reopened"): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  return error instanceof UnreachableError
    ? `The server didn't answer when you ${done} ${title}. The list shows whether it was saved.`
    : `${title} couldn't be ${done}. ${error.message}`;
}

/** Today's tasks in John's order, to check off, and until noon the way to yesterday's. */
export function TodayScreen() {
  const now = useNow();
  const today = dayOf(now);
  const yesterdayIsOpen = isDayOpen(dayBefore(today), now);
  const { data: tasks } = useSuspenseQuery(taskQueries.day(today));
  const { data: deliverables } = useSuspenseQuery(deliverableQueries.list());
  const deliverableTitles = new Map(deliverables.map(({ id, title }) => [id, title]));
  const done = tasks.filter((task) => task.doneOn !== null).length;
  // Why each write since the last press failed. Several can wait, and each may be refused.
  const [failures, setFailures] = useState<string[]>([]);
  const addFailure = (line: string) =>
    setFailures((lines) => (lines.includes(line) ? lines : [...lines, line]));
  const complete = useCompleteTask({
    onFailed: (error, { task }) => addFailure(writeFailed(error, task.title, "checked off")),
  });
  const reopen = useReopenTask({
    onFailed: (error, { task }) => addFailure(writeFailed(error, task.title, "reopened")),
  });

  return (
    <>
      <PageHeader
        title="Today"
        eyebrow={weekdayDay(today, today)}
        actions={
          yesterdayIsOpen && (
            <Link to="/yesterday" className={buttonVariants({ variant: "ghost" })}>
              <ChevronLeft />
              Open yesterday
            </Link>
          )
        }
        caption={yesterdayIsOpen && "Open until 12:00"}
      />
      {tasks.length > 0 ? (
        <Card title="Tasks" caption={`${done} of ${tasks.length} done`}>
          {failures.length > 0 ? (
            <CardBody>
              {failures.map((line) => (
                <ErrorMessage key={line}>{line}</ErrorMessage>
              ))}
            </CardBody>
          ) : null}
          <List>
            {tasks.map((task) => (
              <ListRow
                key={task.id}
                title={task.title}
                detail={detailOf(
                  task,
                  task.deliverableId === null
                    ? undefined
                    : deliverableTitles.get(task.deliverableId),
                  today,
                )}
                finished={task.doneOn !== null}
                before={
                  <Checkbox
                    label={task.title}
                    checked={task.doneOn !== null}
                    onCheckedChange={(checked) => {
                      setFailures([]);
                      (checked ? complete : reopen).mutate({ task, day: today });
                    }}
                  />
                }
              />
            ))}
          </List>
        </Card>
      ) : (
        <Card>
          <EmptyState
            action={
              <Link to="/goals" className={buttonVariants()}>
                Open goals
              </Link>
            }
          >
            No tasks planned for today.
          </EmptyState>
        </Card>
      )}
    </>
  );
}
