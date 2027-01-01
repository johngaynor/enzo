import { type Day, dayAfter, dayOf, type TaskWithHistory } from "@enzo/shared";
import {
  Button,
  Card,
  CardBody,
  CardNote,
  CardSubheading,
  Check,
  Checkbox,
  ChevronRight,
  Columns,
  DatePicker,
  DetailList,
  EmptyState,
  ErrorMessage,
  LabelledText,
  List,
  ListRow,
  PageHeader,
  Pencil,
  QuickAdd,
  Select,
  StatusLabel,
  Trash2,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries } from "../api/goals.ts";
import { type TaskToAdd, taskQueries, useCompleteTask, useReopenTask } from "../api/tasks.ts";
import { weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { CardFailures, useCardFailures } from "./cardFailures.tsx";
import { DateChangesCard } from "./DateChangesCard.tsx";
import { states } from "./statuses.ts";
import { useAddTask } from "./useAddTask.ts";
import { useDeliverableActions } from "./useDeliverableActions.tsx";
import { useTaskMenu } from "./useTaskMenu.tsx";
import { useWriteFailures } from "./useWriteFailures.ts";
import { writeFailed } from "./writeFailed.ts";

const route = getRouteApi("/deliverables/$deliverableId");

/** What a row shows of a task. One that is being added has no id yet, and no task to change. */
type TaskRow = Pick<TaskWithHistory, "title" | "day" | "doneOn"> & {
  key: number | "added";
  task?: TaskWithHistory;
};

/** A row for each task, and one for the added task in the place that the API will give it. */
function rowsOf(tasks: TaskWithHistory[], added: TaskToAdd | undefined): TaskRow[] {
  const rows: TaskRow[] = tasks.map((task) => {
    const { id, title, day, doneOn } = task;
    return { key: id, title, day, doneOn, task };
  });
  if (!added) {
    return rows;
  }
  // The API gives the tasks by day, and then those with none. A new one is the last of its day.
  const { title, day } = added;
  const place =
    day === null
      ? rows.length
      : rows.findLastIndex((row) => row.day !== null && row.day <= day) + 1;
  return rows.toSpliced(place, 0, { key: "added", title, day, doneOn: null });
}

/** The rows under each heading that has any, from rows by day and then those with none. */
function groupsOf(rows: TaskRow[], today: Day) {
  const planned: TaskRow[] = [];
  const unplanned: TaskRow[] = [];
  const doneEarlier: (TaskRow & { day: Day })[] = [];
  for (const row of rows) {
    const { day, doneOn } = row;
    if (day === null) {
      unplanned.push(row);
    } else if (day < today && doneOn !== null) {
      doneEarlier.push({ ...row, day });
    } else {
      // An open one of an earlier day too, until the server has carried it over.
      planned.push(row);
    }
  }
  // Newest first, and the tasks of one day stay in their order.
  doneEarlier.sort((a, b) => (a.day === b.day ? 0 : a.day < b.day ? 1 : -1));
  return [
    { heading: "Planned", rows: planned },
    { heading: "Unplanned", rows: unplanned },
    { heading: "Done earlier", rows: doneEarlier },
  ].filter((group) => group.rows.length > 0);
}

/** The choices of a day for a new task. */
const DAY_OPTIONS = [
  { value: "none", label: "No day" },
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "pick", label: "Pick a day" },
];

type TasksCardProps = {
  deliverableId: number;
  today: Day;
  /** Reads the clock at once, as `useNow` gives it. */
  look: () => Date;
  /** Called as each new task is sent. */
  onSend: () => void;
  tasks: TaskWithHistory[];
  /** Why the writes to its tasks failed, above the list. */
  failures: ReactNode;
  onCheck: (task: TaskWithHistory, checked: boolean) => void;
  menuOf: (task: TaskWithHistory) => ReactNode;
};

/** A deliverable's tasks by day, under the field that adds one for a day or with none. */
function TasksCard({
  deliverableId,
  today,
  look,
  onSend,
  tasks,
  failures,
  onCheck,
  menuOf,
}: TasksCardProps) {
  const [dayChoice, setDayChoice] = useState("none");
  const [pickedDay, setPickedDay] = useState(today);

  /** The day of a task that is sent now. The screen's own can be the day before, just after midnight. */
  const dayToSend = (): Day | null => {
    switch (dayChoice) {
      case "today":
        return dayOf(look());
      case "tomorrow":
        return dayAfter(dayOf(look()));
      case "pick":
        return pickedDay;
      default:
        return null;
    }
  };

  const { draft, setDraft, add, error, added } = useAddTask({
    tasks,
    newTask: () => ({ day: dayToSend(), deliverableId }),
    onSend,
  });
  const rows = rowsOf(tasks, added);
  const done = rows.filter(({ doneOn }) => doneOn !== null).length;

  return (
    <Card title="Tasks" caption={rows.length > 0 && `${done} of ${rows.length} done`}>
      <CardBody>
        <QuickAdd
          label="New task for this deliverable"
          placeholder="Add a task to this deliverable"
          submitLabel="Add task"
          submitVariant="secondary"
          value={draft}
          onValueChange={setDraft}
          onSubmit={add}
          error={error}
          // Another add, or a blank one, would take away the row of a task that isn't read yet.
          pending={added !== undefined}
          controls={
            <>
              <Select
                label="Day"
                hideLabel
                options={DAY_OPTIONS}
                value={dayChoice}
                onValueChange={(choice) => {
                  setDayChoice(choice);
                  setPickedDay(dayOf(look()));
                }}
              />
              {dayChoice === "pick" ? (
                <DatePicker
                  label="Date"
                  hideLabel
                  today={today}
                  value={pickedDay}
                  onValueChange={setPickedDay}
                />
              ) : null}
            </>
          }
        />
      </CardBody>
      {failures}
      {rows.length > 0 ? (
        groupsOf(rows, today).map((group) => (
          <Fragment key={group.heading}>
            <CardSubheading>{group.heading}</CardSubheading>
            <List>
              {group.rows.map(({ key, title, day, doneOn, task }) => (
                <ListRow
                  key={key}
                  title={title}
                  detail={day === null ? "No day" : weekdayDay(day, today)}
                  finished={doneOn !== null}
                  before={
                    <Checkbox
                      label={title}
                      checked={doneOn !== null}
                      disabled={!task}
                      onCheckedChange={(checked) => task && onCheck(task, checked)}
                    />
                  }
                  after={task && menuOf(task)}
                />
              ))}
            </List>
          </Fragment>
        ))
      ) : (
        <EmptyState>No tasks yet.</EmptyState>
      )}
    </Card>
  );
}

/**
 * One deliverable, to finish, edit or delete: its tasks by day, to add to, check off,
 * edit or delete, and beside them what it is, how it stands and how its due date has moved.
 */
export function DeliverableScreen() {
  const { deliverableId } = route.useParams();
  const navigate = route.useNavigate();
  const { data: deliverable } = useSuspenseQuery(deliverableQueries.detail(deliverableId));
  // Not the detail's own, since a write to a task changes the cached lists of tasks.
  const { data: tasks, refetch } = useSuspenseQuery(taskQueries.deliverable(deliverableId));
  const { data: goals } = useSuspenseQuery(goalQueries.list());
  const { data: deliverables } = useSuspenseQuery(deliverableQueries.list());
  const { now, look } = useNow();
  const today = dayOf(now);
  const { goalId, title, state, startDate, dueDate, finishedOn, notes } = deliverable;
  const { failures, clearFailures, showFailure } = useWriteFailures();
  const { addFailure, failuresIn, clearFailures: clearTaskFailures } = useCardFailures<"tasks">();
  // A write of the deliverable or of a task takes away what either said of an earlier one.
  const clearAll = () => {
    clearFailures();
    clearTaskFailures();
  };
  const { finish, reopen, edit, askToDelete, deleting, beingWritten, dialogs } =
    useDeliverableActions({
      today,
      // Its own goal is there when it is over too, so that the dialog can show its name.
      goals: goals.filter((goal) => goal.status === "active" || goal.id === goalId),
      unanswered: {
        finish:
          "The server didn't answer, so the deliverable may already be finished. Check its state before you finish it again.",
        reopen:
          "The server didn't answer, so the deliverable may already be reopened. Check its state before you reopen it again.",
        // Had it been deleted, the not found screen would show in place of this one.
        delete:
          "The server didn't answer when you deleted the deliverable. It is still here, so you can delete it again.",
      },
      onDeleted: () => navigate({ to: "/goals/$goalId", params: { goalId }, replace: true }),
      clearFailures: clearAll,
      showFailure: (write, unanswered) => {
        clearTaskFailures();
        showFailure(write, unanswered);
      },
    });
  const writing = deleting || beingWritten(deliverable);

  // While the screen is open, the day can change, and the server then carries over what was
  // left open. Checked off with the day it had before, a task would count for that day.
  const readOn = useRef(today);
  useEffect(() => {
    if (readOn.current !== today) {
      readOn.current = today;
      void refetch();
    }
  }, [today, refetch]);

  const taskFailures = <CardFailures failures={failuresIn("tasks")} />;
  const completeTask = useCompleteTask({
    onFailed: (error, { task }) =>
      addFailure("tasks", writeFailed(error, task.title, "checked off")),
  });
  const reopenTask = useReopenTask({
    onFailed: (error, { task }) => addFailure("tasks", writeFailed(error, task.title, "reopened")),
  });
  const checkTask = (task: TaskWithHistory, checked: boolean) => {
    clearAll();
    const write = checked ? completeTask : reopenTask;
    write.mutate({ task, day: task.day, today });
  };
  const { menuOf, dialogs: taskDialogs } = useTaskMenu({
    today,
    deliverables,
    listsEveryDay: true,
    onWrite: clearAll,
    onFailed: (line) => addFailure("tasks", line),
  });

  const goalLink = (
    <Link to="/goals/$goalId" params={{ goalId }}>
      {/* The two are read apart, so the list may not have the goal for a moment. */}
      {goals.find(({ id }) => id === goalId)?.title ?? "Goal"}
    </Link>
  );

  const about = (
    <Card title="About" status={<StatusLabel status={states[state]} />}>
      <CardBody>
        <DetailList
          details={[
            { label: "Goal", value: goalLink },
            { label: "Start date", value: weekdayDay(startDate, today) },
            { label: "Due date", value: weekdayDay(dueDate, today) },
            { label: "Finished", value: finishedOn ? weekdayDay(finishedOn, today) : "–" },
          ]}
        />
        {deliverable.dueAfterGoalTarget ? (
          <CardNote>Due after the goal's target date</CardNote>
        ) : null}
        {notes ? <LabelledText label="Notes">{notes}</LabelledText> : null}
      </CardBody>
    </Card>
  );

  return (
    <>
      <PageHeader
        title={title}
        eyebrow={
          <>
            <Link to="/goals">Goals</Link>
            <ChevronRight />
            {goalLink}
            <ChevronRight />
            Deliverable
          </>
        }
        // A second delete would take the place of the first, which then wouldn't open the goal.
        actions={
          <>
            {state === "finished" ? (
              <Button variant="primary" disabled={writing} onClick={() => reopen(deliverable)}>
                Reopen deliverable
              </Button>
            ) : (
              <Button variant="primary" disabled={writing} onClick={() => finish(deliverable)}>
                <Check />
                Finish deliverable
              </Button>
            )}
            <Button disabled={deleting} onClick={() => edit(deliverable)}>
              <Pencil />
              Edit deliverable
            </Button>
            <Button
              variant="destructive"
              disabled={deleting}
              onClick={() => askToDelete(deliverable)}
            >
              <Trash2 />
              Delete deliverable
            </Button>
          </>
        }
      />
      {failures.map((line) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
      {dialogs}
      {taskDialogs}
      <Columns
        keepSide
        side={
          <>
            {about}
            <DateChangesCard date="Due date" changes={deliverable.dateChanges} today={today} />
          </>
        }
      >
        {/* By its key, what was typed for one deliverable never shows at another. */}
        <TasksCard
          key={deliverableId}
          deliverableId={deliverableId}
          today={today}
          look={look}
          // Adding is a write too, and the lines about earlier ones go with it.
          onSend={clearAll}
          tasks={tasks}
          failures={taskFailures}
          onCheck={checkTask}
          menuOf={menuOf}
        />
      </Columns>
    </>
  );
}
