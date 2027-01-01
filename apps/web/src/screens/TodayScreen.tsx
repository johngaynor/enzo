import { type Day, dayBefore, dayOf, isDayOpen, type TaskWithHistory } from "@enzo/shared";
import {
  buttonVariants,
  Card,
  Checkbox,
  ChevronLeft,
  EmptyState,
  List,
  ListRow,
  PageHeader,
  QuickAdd,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import { UnreachableError } from "../api/http.ts";
import { taskQueries, useCreateTask } from "../api/tasks.ts";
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

/** Why the task wasn't added, or may not have been, as one sentence or two. */
function addingFailed(error: Error): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  return error instanceof UnreachableError
    ? "The server didn't answer, so this task may already be saved. Check the list before you add it again."
    : error.message;
}

/** Today's tasks in John's order, a field to add one, and until noon the way to yesterday's. */
export function TodayScreen() {
  const now = useNow();
  const today = dayOf(now);
  const yesterdayIsOpen = isDayOpen(dayBefore(today), now);
  const { data: tasks } = useSuspenseQuery(taskQueries.day(today));
  const { data: deliverables } = useSuspenseQuery(deliverableQueries.list());
  const deliverableTitles = new Map(deliverables.map(({ id, title }) => [id, title]));
  const done = tasks.filter((task) => task.doneOn !== null).length;

  const create = useCreateTask();
  const [draft, setDraft] = useState("");
  const [submittedBlank, setSubmittedBlank] = useState(false);
  // The task being saved. Past midnight it belongs to a day that isn't shown any more.
  const adding = create.isPending && create.variables.day === today ? create.variables : undefined;
  const total = tasks.length + (adding ? 1 : 0);

  const add = () => {
    const title = draft.trim();
    setSubmittedBlank(!title);
    if (!title) {
      // An earlier refusal was about another title.
      create.reset();
      return;
    }
    setDraft("");
    create.mutate(
      { title, day: today },
      // The title comes back, unless something new was typed meanwhile.
      { onError: () => setDraft((since) => (since.trim() ? since : title)) },
    );
  };

  let addError: string | undefined;
  if (submittedBlank && !draft.trim()) {
    addError = "Enter a title.";
  } else if (create.error) {
    addError = addingFailed(create.error);
  }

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
      <QuickAdd
        label="New task for today"
        placeholder="Add a task for today"
        submitLabel="Add task"
        value={draft}
        onValueChange={setDraft}
        onSubmit={add}
        error={addError}
        pending={create.isPending}
      />
      {total > 0 ? (
        <Card title="Tasks" caption={`${done} of ${total} done`}>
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
                before={<Checkbox label={task.title} checked={task.doneOn !== null} disabled />}
              />
            ))}
            {adding && (
              <ListRow
                title={adding.title}
                before={<Checkbox label={adding.title} checked={false} disabled />}
              />
            )}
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
