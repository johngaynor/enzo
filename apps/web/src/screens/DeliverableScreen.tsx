import { type Day, dayOf, type TaskWithHistory } from "@enzo/shared";
import {
  Card,
  CardBody,
  CardNote,
  CardSubheading,
  Checkbox,
  ChevronRight,
  Columns,
  DetailList,
  EmptyState,
  LabelledText,
  List,
  ListRow,
  PageHeader,
  StatusLabel,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { Fragment, useEffect, useRef } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries } from "../api/goals.ts";
import { taskQueries, useCompleteTask, useReopenTask } from "../api/tasks.ts";
import { weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { CardFailures, useCardFailures } from "./cardFailures.tsx";
import { DateChangesCard } from "./DateChangesCard.tsx";
import { states } from "./statuses.ts";
import { useTaskMenu } from "./useTaskMenu.tsx";
import { writeFailed } from "./writeFailed.ts";

const route = getRouteApi("/deliverables/$deliverableId");

/** The tasks under each heading that has any. The API gives them by day, and then those with none. */
function groupsOf(tasks: TaskWithHistory[], today: Day) {
  const planned: TaskWithHistory[] = [];
  const unplanned: TaskWithHistory[] = [];
  const doneEarlier: (TaskWithHistory & { day: Day })[] = [];
  for (const task of tasks) {
    const { day, doneOn } = task;
    if (day === null) {
      unplanned.push(task);
    } else if (day < today && doneOn !== null) {
      doneEarlier.push({ ...task, day });
    } else {
      // An open one of an earlier day too, until the server has carried it over.
      planned.push(task);
    }
  }
  // Newest first, and the tasks of one day stay in their order.
  doneEarlier.sort((a, b) => (a.day === b.day ? 0 : a.day < b.day ? 1 : -1));
  return [
    { heading: "Planned", tasks: planned },
    { heading: "Unplanned", tasks: unplanned },
    { heading: "Done earlier", tasks: doneEarlier },
  ].filter((group) => group.tasks.length > 0);
}

/**
 * One deliverable: its tasks by day, to check off, edit or delete, and beside them
 * what it is, how it stands and how its due date has moved.
 */
export function DeliverableScreen() {
  const { deliverableId } = route.useParams();
  const { data: deliverable } = useSuspenseQuery(deliverableQueries.detail(deliverableId));
  // Not the detail's own, since a write to a task changes the cached lists of tasks.
  const { data: tasks, refetch } = useSuspenseQuery(taskQueries.deliverable(deliverableId));
  const { data: goals } = useSuspenseQuery(goalQueries.list());
  const { data: deliverables } = useSuspenseQuery(deliverableQueries.list());
  const today = dayOf(useNow().now);
  const { goalId, title, state, startDate, dueDate, finishedOn, notes } = deliverable;
  const done = tasks.filter(({ doneOn }) => doneOn !== null).length;

  // While the screen is open, the day can change, and the server then carries over what was
  // left open. Checked off with the day it had before, a task would count for that day.
  const readOn = useRef(today);
  useEffect(() => {
    if (readOn.current !== today) {
      readOn.current = today;
      void refetch();
    }
  }, [today, refetch]);

  const { addFailure, failuresIn, clearFailures } = useCardFailures<"tasks">();
  const failures = <CardFailures failures={failuresIn("tasks")} />;
  const complete = useCompleteTask({
    onFailed: (error, { task }) =>
      addFailure("tasks", writeFailed(error, task.title, "checked off")),
  });
  const reopen = useReopenTask({
    onFailed: (error, { task }) => addFailure("tasks", writeFailed(error, task.title, "reopened")),
  });
  const { menuOf, dialogs } = useTaskMenu({
    today,
    deliverables,
    listsEveryDay: true,
    onWrite: clearFailures,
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
      />
      {dialogs}
      <Columns
        keepSide
        side={
          <>
            {about}
            <DateChangesCard date="Due date" changes={deliverable.dateChanges} today={today} />
          </>
        }
      >
        {tasks.length > 0 ? (
          <Card title="Tasks" caption={`${done} of ${tasks.length} done`}>
            {failures}
            {groupsOf(tasks, today).map((group) => (
              <Fragment key={group.heading}>
                <CardSubheading>{group.heading}</CardSubheading>
                <List>
                  {group.tasks.map((task) => (
                    <ListRow
                      key={task.id}
                      title={task.title}
                      detail={task.day === null ? "No day" : weekdayDay(task.day, today)}
                      finished={task.doneOn !== null}
                      before={
                        <Checkbox
                          label={task.title}
                          checked={task.doneOn !== null}
                          onCheckedChange={(checked) => {
                            clearFailures();
                            (checked ? complete : reopen).mutate({ task, day: task.day, today });
                          }}
                        />
                      }
                      after={menuOf(task)}
                    />
                  ))}
                </List>
              </Fragment>
            ))}
          </Card>
        ) : (
          <Card title="Tasks">
            {failures}
            <EmptyState>No tasks yet.</EmptyState>
          </Card>
        )}
      </Columns>
    </>
  );
}
