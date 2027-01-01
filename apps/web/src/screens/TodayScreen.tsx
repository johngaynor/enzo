import {
  type Day,
  dayAfter,
  dayBefore,
  dayOf,
  isDayOpen,
  type TaskWithHistory,
} from "@enzo/shared";
import {
  ArrowRight,
  Button,
  buttonVariants,
  Calendar,
  CalendarCheck,
  CalendarOff,
  Card,
  CardBody,
  Checkbox,
  ChevronLeft,
  Confirmation,
  EmptyState,
  ErrorMessage,
  List,
  ListRow,
  Menu,
  type MenuItem,
  PageHeader,
  SortableList,
  useToast,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { deliverableQueries } from "../api/deliverables.ts";
import {
  type TaskToDelete,
  type TaskToMove,
  taskQueries,
  useCompleteTask,
  useDeleteTask,
  useMoveTask,
  useReopenTask,
  useReorderTasks,
} from "../api/tasks.ts";
import { weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { MoveTaskDialog } from "./MoveTaskDialog.tsx";
import { failureLine, writeFailed } from "./writeFailed.ts";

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

type CardName = "tasks" | "unplanned";

/** Why a write failed, and the card where John pressed. */
type Failure = { card: CardName; line: string };

/** The card of a day's list, or of the unplanned tasks for `null`. */
const cardOf = (day: Day | null): CardName => (day === null ? "unplanned" : "tasks");

/** Why the writes made in a card failed, above its list or its empty state. */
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
 * Today's tasks in John's order, to check off, reorder or move, then the ones
 * with no day, to plan, and until noon the way to yesterday's.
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
  // The Unplanned card goes with the last of its tasks, and what failed there must still be said.
  const failuresWithNoCard = unplanned.length === 0 ? failuresIn("unplanned") : [];

  const complete = useCompleteTask({
    onFailed: (error, { task, day }) =>
      addFailure(cardOf(day), writeFailed(error, task.title, "checked off")),
  });
  const reopen = useReopenTask({
    onFailed: (error, { task, day }) =>
      addFailure(cardOf(day), writeFailed(error, task.title, "reopened")),
  });

  const showToast = useToast();
  const undo = useMoveTask({
    // Where the task went may not be on this screen, so its own card can't say it.
    onFailed: (error, { task }) => addFailure("tasks", writeFailed(error, task.title, "moved")),
  });
  /** Says where a task went, unless it is where it was or on this day's list, which shows it. */
  const sayMoved = (saved: TaskWithHistory, { task }: TaskToMove) => {
    if (saved.day === task.day || saved.day === today) {
      return;
    }
    const place = saved.day === null ? "unplanned" : weekdayDay(saved.day, today);
    showToast({
      text: `${task.title} moved to ${place}.`,
      action: {
        label: "Undo move",
        onSelect: () => {
          setFailures([]);
          undo.mutate({ task: saved, day: task.day });
        },
      },
    });
  };
  const move = useMoveTask({
    onSaved: sayMoved,
    onFailed: (error, { task }) =>
      addFailure(cardOf(task.day), writeFailed(error, task.title, "moved")),
  });
  const moveTo = (task: TaskWithHistory, day: Day | null) => {
    setFailures([]);
    move.mutate({ task, day });
  };
  // The task whose day the dialog asks for. `opening` counts the times it was opened, so that each starts afresh.
  const [moving, setMoving] = useState<{ open: boolean; opening: number; task?: TaskWithHistory }>({
    open: false,
    opening: 0,
  });

  const remove = useDeleteTask({
    onFailed: (error, { task, day }) =>
      addFailure(cardOf(day), writeFailed(error, task.title, "deleted")),
  });
  // What the confirmation asks about. It stays while the confirmation closes, which still names it.
  const [deleting, setDeleting] = useState<{ open: boolean; asked?: TaskToDelete }>({
    open: false,
  });
  const reachable = useReachable();

  const menuItemsOf = (task: TaskWithHistory, day: Day | null): MenuItem[] => [
    ...(day === null
      ? [{ label: "Plan for today", icon: <CalendarCheck />, onSelect: () => moveTo(task, today) }]
      : []),
    {
      label: "Move to tomorrow",
      icon: <ArrowRight />,
      onSelect: () => moveTo(task, dayAfter(today)),
    },
    {
      label: "Move to another day",
      icon: <Calendar />,
      onSelect: () => setMoving(({ opening }) => ({ task, open: true, opening: opening + 1 })),
    },
    ...(day === null
      ? []
      : [
          { label: "Move to unplanned", icon: <CalendarOff />, onSelect: () => moveTo(task, null) },
        ]),
    {
      label: "Delete task",
      destructive: true,
      onSelect: () => setDeleting({ open: true, asked: { task, day } }),
    },
  ];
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
    after: <Menu label={`Open the menu for ${task.title}`} items={menuItemsOf(task, day)} />,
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
      {moving.task ? (
        <MoveTaskDialog
          key={moving.opening}
          task={moving.task}
          open={moving.open}
          today={today}
          onSend={() => setFailures([])}
          onSaved={sayMoved}
          onClose={() => setMoving((last) => ({ ...last, open: false }))}
        />
      ) : null}
      {deleting.asked ? (
        <Confirmation
          // It shows over the whole page, so it makes way for the unreachable screen.
          open={deleting.open && reachable}
          onOpenChange={(open) => setDeleting((last) => ({ ...last, open }))}
          title="Delete this task?"
          confirmLabel="Delete task"
          onConfirm={() => {
            if (deleting.asked) {
              setFailures([]);
              remove.mutate(deleting.asked);
            }
          }}
        >
          {`${deleting.asked.task.title} will be deleted. Past snapshots do not change.`}
        </Confirmation>
      ) : null}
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
          <CardFailures failures={failuresIn("tasks")} />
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
                afterWide={
                  task.doneOn === null ? (
                    <Button
                      variant="ghost"
                      aria-label={`Plan for today: ${task.title}`}
                      onClick={() => moveTo(task, today)}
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
