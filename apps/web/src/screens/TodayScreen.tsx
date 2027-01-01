import { type Day, dayBefore, dayOf, isDayOpen, type TaskWithHistory } from "@enzo/shared";
import {
  Button,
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
  SortableList,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import { UnreachableError } from "../api/http.ts";
import {
  taskQueries,
  useCompleteTask,
  useMoveTask,
  useReopenTask,
  useReorderTasks,
} from "../api/tasks.ts";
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

/** What couldn't be done, and why: what John `did`, such as "reopened Run 6 miles", and how it `failed`. */
function failureLine(error: Error, did: string, failed: string): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  return error instanceof UnreachableError
    ? `The server didn't answer when you ${did}. The list shows whether it was saved.`
    : `${failed}. ${error.message}`;
}

/** What couldn't be done to a task, and why. */
function writeFailed(
  error: Error,
  title: string,
  done: "checked off" | "reopened" | "moved",
): string {
  return failureLine(error, `${done} ${title}`, `${title} couldn't be ${done}`);
}

type CardName = "tasks" | "unplanned";

/** Why a write failed, and the card where John pressed. */
type Failure = { card: CardName; line: string };

/** The card of a day's list, or of the unplanned tasks for `null`. */
const cardOf = (day: Day | null): CardName => (day === null ? "unplanned" : "tasks");

/** Why the writes made in a card failed, between its heading and its list. */
function CardFailures({ failures }: { failures: Failure[] }) {
  return failures.length > 0 ? (
    <CardBody>
      {failures.map(({ line }) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
    </CardBody>
  ) : null;
}

/**
 * Today's tasks in John's order, to check off and reorder, then the ones with no
 * day, to put on today, and until noon the way to yesterday's.
 */
export function TodayScreen() {
  const now = useNow();
  const today = dayOf(now);
  const yesterdayIsOpen = isDayOpen(dayBefore(today), now);
  const { data: tasks } = useSuspenseQuery(taskQueries.day(today));
  const { data: everUnplanned } = useSuspenseQuery(taskQueries.unplanned());
  const { data: deliverables } = useSuspenseQuery(deliverableQueries.list());
  const deliverableTitles = new Map(deliverables.map(({ id, title }) => [id, title]));
  const done = tasks.filter((task) => task.doneOn !== null).length;
  const unplanned = everUnplanned.filter(({ doneOn }) => doneOn === null || doneOn === today);
  const open = unplanned.filter((task) => task.doneOn === null).length;

  // Why each write since the last press failed. Several can wait, and each may be refused.
  const [failures, setFailures] = useState<Failure[]>([]);
  const addFailure = (card: CardName, line: string) =>
    setFailures((others) =>
      others.some((other) => other.card === card && other.line === line)
        ? others
        : [...others, { card, line }],
    );
  const failuresIn = (card: CardName) => failures.filter((failure) => failure.card === card);
  // A card goes with the last of its tasks, and what failed there must still be said.
  const failuresWithNoCard = [
    ...(tasks.length === 0 ? failuresIn("tasks") : []),
    ...(unplanned.length === 0 ? failuresIn("unplanned") : []),
  ];

  const complete = useCompleteTask({
    onFailed: (error, { task, day }) =>
      addFailure(cardOf(day), writeFailed(error, task.title, "checked off")),
  });
  const reopen = useReopenTask({
    onFailed: (error, { task, day }) =>
      addFailure(cardOf(day), writeFailed(error, task.title, "reopened")),
  });
  const move = useMoveTask({
    onFailed: (error, { task }) => addFailure("unplanned", writeFailed(error, task.title, "moved")),
  });
  const reorder = useReorderTasks({
    onFailed: (error) =>
      addFailure(
        "tasks",
        failureLine(error, "changed the order", "The new order couldn't be saved"),
      ),
  });

  /** What a task's row shows in the list of a day, or in the unplanned one for `null`. */
  const rowOf = (task: TaskWithHistory, day: Day | null) => ({
    title: task.title,
    detail: detailOf(
      task,
      task.deliverableId === null ? undefined : deliverableTitles.get(task.deliverableId),
      today,
    ),
    finished: task.doneOn !== null,
    before: (
      <Checkbox
        label={task.title}
        checked={task.doneOn !== null}
        onCheckedChange={(checked) => {
          setFailures([]);
          (checked ? complete : reopen).mutate({ task, day, today });
        }}
      />
    ),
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
      {failuresWithNoCard.map(({ card, line }) => (
        <ErrorMessage key={`${card} ${line}`}>{line}</ErrorMessage>
      ))}
      {tasks.length > 0 ? (
        <Card title="Tasks" caption={`${done} of ${tasks.length} done`}>
          <CardFailures failures={failuresIn("tasks")} />
          <SortableList
            items={tasks.map((task) => ({
              id: task.id,
              name: task.title,
              row: rowOf(task, today),
            }))}
            onReorder={(taskIds) => {
              setFailures([]);
              reorder.mutate({ day: today, taskIds });
            }}
          />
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
      {unplanned.length > 0 ? (
        <Card
          title="Unplanned"
          caption={open > 0 && `${open} ${open === 1 ? "task" : "tasks"} with no day`}
        >
          <CardFailures failures={failuresIn("unplanned")} />
          <List>
            {unplanned.map((task) => (
              <ListRow
                key={task.id}
                {...rowOf(task, null)}
                after={
                  task.doneOn === null ? (
                    <Button
                      variant="ghost"
                      aria-label={`Plan for today: ${task.title}`}
                      onClick={() => {
                        setFailures([]);
                        move.mutate({ task, day: today });
                      }}
                    >
                      Plan for today
                    </Button>
                  ) : null
                }
              />
            ))}
          </List>
        </Card>
      ) : null}
    </>
  );
}
