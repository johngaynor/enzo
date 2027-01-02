import {
  type Day,
  dayBefore,
  dayOf,
  type GoalWithStatus,
  isDayOpen,
  periodOf,
  type TaskWithHistory,
  type WeeklySnapshot,
} from "@enzo/shared";
import {
  Button,
  buttonVariants,
  Card,
  CardBody,
  CardNote,
  Checkbox,
  ChevronLeft,
  Columns,
  DayBars,
  EmptyState,
  ErrorMessage,
  List,
  ListRow,
  PageHeader,
  ProgressBar,
  QuickAdd,
  SortableList,
  StatusLabel,
} from "@enzo/ui";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries } from "../api/goals.ts";
import { isSettingOn, settingQueries } from "../api/settings.ts";
import { snapshotQueries } from "../api/snapshots.ts";
import { taskQueries, useCompleteTask, useReopenTask, useReorderTasks } from "../api/tasks.ts";
import { dayRange, weekdayDay } from "../days.ts";
import { useNewDay } from "../useNewDay.ts";
import { useNow } from "../useNow.ts";
import { CardFailures, useCardFailures } from "./cardFailures.tsx";
import { MentalsRow } from "./MentalsRow.tsx";
import { paces } from "./statuses.ts";
import { useAddTask } from "./useAddTask.ts";
import { useTaskMenu } from "./useTaskMenu.tsx";
import { WorkClock } from "./WorkClock.tsx";
import { failureLine, writeFailed } from "./writeFailed.ts";

/** What a task belongs to and how it got to its day, or nothing when there is none of it to say. */
function detailOf(
  task: TaskWithHistory,
  deliverable: string | undefined,
  today: Day,
  showCarryOverCount: boolean,
) {
  const { day, movedFrom, carryOverCount } = task;
  const parts = [
    deliverable,
    // A task taken off its day and put back was last moved from that same day.
    movedFrom !== null && movedFrom !== day && `Moved here from ${weekdayDay(movedFrom, today)}`,
    showCarryOverCount &&
      carryOverCount > 0 &&
      `Carried over ${carryOverCount} ${carryOverCount === 1 ? "time" : "times"}`,
  ];
  return parts.filter(Boolean).join(" · ");
}

type CardName = "tasks" | "unplanned";

/** The card of a day's list, or of the unplanned tasks for `null`. */
const cardOf = (day: Day | null): CardName => (day === null ? "unplanned" : "tasks");

/**
 * How the week that holds today stands so far, with the way to it. That week
 * freezes only at noon on the next Monday, so it is never frozen here.
 */
function WeekCard({ snapshot, today }: { snapshot: WeeklySnapshot; today: Day }) {
  const { counts, days } = snapshot.content;
  const { firstDay, lastDay } = periodOf("weekly", today);
  const soFar =
    counts.planned === 0
      ? "No tasks planned this week."
      : `${counts.done} of ${counts.planned} tasks done so far.`;

  return (
    <Card
      title="This week"
      caption={
        <Link to="/snapshots" search={{ kind: "weekly" }}>
          {dayRange(firstDay, lastDay, today)}
        </Link>
      }
    >
      <CardBody>
        <DayBars size="small" label="Tasks done out of tasks planned" days={days} today={today} />
        <CardNote>{`${soFar} Not yet frozen.`}</CardNote>
      </CardBody>
    </Card>
  );
}

/** How each active goal stands, of all the goals, with the way to it and to the Goals screen. */
function GoalsCard({ goals }: { goals: GoalWithStatus[] }) {
  const active = goals.filter(({ status }) => status === "active");

  return (
    <Card title="Goals" caption={<Link to="/goals">{`${active.length} active`}</Link>}>
      {active.length > 0 ? (
        <List>
          {active.map(({ id, title, progress, pace }) => (
            <ListRow
              key={id}
              title={
                <Link to="/goals/$goalId" params={{ goalId: id }}>
                  {title}
                </Link>
              }
              detail={
                <ProgressBar
                  done={progress.finished}
                  total={progress.total}
                  label="Deliverables finished"
                />
              }
              after={pace && <StatusLabel status={paces[pace]} />}
            />
          ))}
        </List>
      ) : (
        <EmptyState>No active goals.</EmptyState>
      )}
    </Card>
  );
}

/**
 * The work clock while the Work area is on, then the last stress check-in with
 * the way to Mentals while that is on, then today's tasks in John's order, to
 * add to, check off, reorder, edit or move, then the ones with no day, to plan,
 * and until noon the way to yesterday's. This week so far and the active goals
 * stand at the side.
 */
export function TodayScreen() {
  const { now, look } = useNow();
  const today = dayOf(now);
  const yesterdayIsOpen = isDayOpen(dayBefore(today), now);
  const { data: tasks } = useSuspenseQuery(taskQueries.day(today));
  const { data: everUnplanned } = useSuspenseQuery(taskQueries.unplanned());
  const { data: deliverables } = useSuspenseQuery(deliverableQueries.list());
  const { data: settings } = useSuspenseQuery(settingQueries.list());
  const goals = useQuery(goalQueries.list());
  const week = useQuery(snapshotQueries.period(periodOf("weekly", today)));
  // The server works out each pace for the day it is asked on, and carries tasks over at midnight.
  useNewDay(now, () => {
    void goals.refetch();
    void week.refetch();
  });
  // After a failed read a query still holds its old answer, so go by its status.
  const weekCard = week.isSuccess && week.data?.kind === "weekly" && (
    <WeekCard snapshot={week.data} today={today} />
  );
  const goalsCard = goals.isSuccess && <GoalsCard goals={goals.data} />;
  const deliverableTitles = new Map(deliverables.map(({ id, title }) => [id, title]));
  const done = tasks.filter((task) => task.doneOn !== null).length;
  const unplanned = everUnplanned.filter(({ doneOn }) => doneOn === null || doneOn === today);
  const open = unplanned.filter((task) => task.doneOn === null).length;

  const { addFailure, failuresIn, clearFailures } = useCardFailures<CardName>();

  const complete = useCompleteTask({
    onFailed: (error, { task, day }) =>
      addFailure(cardOf(day), writeFailed(error, task.title, "checked off")),
  });
  const reopen = useReopenTask({
    onFailed: (error, { task, day }) =>
      addFailure(cardOf(day), writeFailed(error, task.title, "reopened")),
  });

  const { menuOf, moveTo, dialogs } = useTaskMenu({
    today,
    deliverables,
    shownDay: today,
    onWrite: clearFailures,
    onFailed: (line, day) => addFailure(cardOf(day), line),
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
      isSettingOn(settings, "show-carry-over-count"),
    ),
    finished: task.doneOn !== null,
    before: (
      <Checkbox
        label={task.title}
        checked={task.doneOn !== null}
        onCheckedChange={(checked) => {
          clearFailures();
          (checked ? complete : reopen).mutate({ task, day, today });
        }}
      />
    ),
    after: menuOf(task),
  });

  const { draft, setDraft, add, error, saving, added } = useAddTask({
    tasks,
    // Just after midnight the screen may still show the day before, and the
    // server would count a task added there as carried over.
    newTask: () => ({ day: dayOf(look()) }),
    // Adding is a write too, and the lines about earlier ones go with it.
    onSend: clearFailures,
  });
  // Past midnight it belongs to a day that isn't shown any more.
  const adding = added?.day === today ? added : undefined;
  const total = tasks.length + (adding ? 1 : 0);
  // The Unplanned card goes with the last of its tasks, and what failed there must still be said.
  const failuresWithNoCard = unplanned.length === 0 ? failuresIn("unplanned") : [];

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
      {dialogs}
      <Columns
        side={
          (weekCard || goalsCard) && (
            <>
              {weekCard}
              {goalsCard}
            </>
          )
        }
      >
        {isSettingOn(settings, "show-work") ? <WorkClock /> : null}
        {isSettingOn(settings, "show-mentals") ? <MentalsRow /> : null}
        <QuickAdd
          label="New task for today"
          placeholder="Add a task for today"
          submitLabel="Add task"
          value={draft}
          onValueChange={setDraft}
          onSubmit={add}
          error={error}
          // Another add, or a blank one, would take away the row of a task that isn't read yet.
          pending={saving || adding !== undefined}
        />
        {total > 0 ? (
          <Card title="Tasks" caption={`${done} of ${total} done`}>
            <CardFailures failures={failuresIn("tasks")} />
            <SortableList
              items={tasks.map((task) => ({
                id: task.id,
                name: task.title,
                row: rowOf(task, today),
              }))}
              onReorder={(taskIds) => {
                clearFailures();
                reorder.mutate({ day: today, taskIds });
              }}
              // While it shows, no row can be moved: the server refuses an order without the new task.
              pending={
                adding && {
                  title: adding.title,
                  before: <Checkbox label={adding.title} checked={false} disabled />,
                }
              }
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
      </Columns>
    </>
  );
}
