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
  EmptyState,
  ErrorMessage,
  List,
  ListRow,
  Menu,
  type MenuItem,
  PageHeader,
  useToast,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import {
  type TaskToMove,
  taskQueries,
  useCompleteTask,
  useMoveTask,
  useReopenTask,
} from "../api/tasks.ts";
import { weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { MoveTaskDialog } from "./MoveTaskDialog.tsx";
import { writeFailed } from "./writeFailed.ts";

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

type TaskRowProps = {
  task: TaskWithHistory;
  detail: string;
  onCheckedChange: (checked: boolean) => void;
  menuItems: MenuItem[];
  /** A button before the menu, for something that the menu has too. The phone drops it. */
  button?: ReactNode;
};

/** One task with its box and its menu, in either card. */
function TaskRow({ task, detail, onCheckedChange, menuItems, button }: TaskRowProps) {
  const isDone = task.doneOn !== null;
  return (
    <ListRow
      title={task.title}
      detail={detail}
      finished={isDone}
      before={<Checkbox label={task.title} checked={isDone} onCheckedChange={onCheckedChange} />}
      afterWide={button}
      after={<Menu label={`Open the menu for ${task.title}`} items={menuItems} />}
    />
  );
}

/**
 * Today's tasks in John's order, to check off or move, then the ones with no day,
 * to plan, and until noon the way to yesterday's.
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
  ];

  /** What a task's row needs in the list of a day, or in the unplanned one for `null`. */
  const rowOf = (task: TaskWithHistory, day: Day | null) => ({
    task,
    detail: detailOf(
      task,
      task.deliverableId === null ? undefined : deliverableTitles.get(task.deliverableId),
      today,
    ),
    onCheckedChange: (checked: boolean) => {
      setFailures([]);
      (checked ? complete : reopen).mutate({ task, day, today });
    },
    menuItems: menuItemsOf(task, day),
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
      {tasks.length > 0 ? (
        <Card title="Tasks" caption={`${done} of ${tasks.length} done`}>
          <CardFailures failures={failuresIn("tasks")} />
          <List>
            {tasks.map((task) => (
              <TaskRow key={task.id} {...rowOf(task, today)} />
            ))}
          </List>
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
              <TaskRow
                key={task.id}
                {...rowOf(task, null)}
                button={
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
