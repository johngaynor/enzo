import {
  type Day,
  type DeliverableState,
  type DeliverableWithState,
  dayOf,
  type GoalPace,
  type GoalWithStatus,
} from "@enzo/shared";
import {
  Button,
  Card,
  CardBody,
  CardGrid,
  CardNote,
  EmptyState,
  List,
  ListRow,
  PageHeader,
  Plus,
  ProgressBar,
  StatusLabel,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { deliverableQueries, useCreateDeliverable } from "../api/deliverables.ts";
import { goalQueries, useCreateGoal } from "../api/goals.ts";
import { UnreachableError } from "../api/http.ts";
import { dayRange, quarterOf, shortDay } from "../days.ts";
import { DeliverableDialog } from "./DeliverableDialog.tsx";
import { GoalDialog } from "./GoalDialog.tsx";

const route = getRouteApi("/goals/");

const paces = { on_pace: "on-pace", off_pace: "off-pace" } as const satisfies Record<
  GoalPace,
  string
>;

const states = {
  upcoming: "upcoming",
  in_progress: "in-progress",
  overdue: "overdue",
  finished: "finished",
} as const satisfies Record<DeliverableState, string>;

/** The goals that are over, in the order their groups show. */
const groups = [
  { status: "achieved", title: "Achieved" },
  { status: "missed", title: "Missed" },
  { status: "dropped", title: "Dropped" },
] as const;

function GoalLink({ goal }: { goal: GoalWithStatus }) {
  return (
    <Link to="/goals/$goalId" params={{ goalId: goal.id }}>
      {goal.title}
    </Link>
  );
}

function DeliverableRow({ deliverable, today }: { deliverable: DeliverableWithState; today: Day }) {
  const { id, title, startDate, dueDate, finishedOn, state, dueAfterGoalTarget } = deliverable;
  const dates = dayRange(startDate, dueDate, today);
  return (
    <ListRow
      title={
        <Link to="/deliverables/$deliverableId" params={{ deliverableId: id }}>
          {title}
        </Link>
      }
      detail={dueAfterGoalTarget ? `${dates} · Due after the goal's target date` : dates}
      finished={state === "finished"}
      after={
        <StatusLabel
          status={states[state]}
          detail={finishedOn ? shortDay(finishedOn, today) : undefined}
        />
      }
    />
  );
}

type ActiveGoalProps = {
  goal: GoalWithStatus;
  /** The goal's own, in the order the API gives. */
  deliverables: DeliverableWithState[];
  today: Day;
  onAddDeliverable: () => void;
};

function ActiveGoal({ goal, deliverables, today, onAddDeliverable }: ActiveGoalProps) {
  const { why, progress, pace } = goal;
  return (
    <Card
      title={<GoalLink goal={goal} />}
      caption={`by ${shortDay(goal.targetDate, today)}`}
      status={pace && <StatusLabel status={paces[pace]} />}
      footer={
        <Button variant="ghost" onClick={onAddDeliverable}>
          <Plus />
          Add deliverable
        </Button>
      }
    >
      <CardBody>
        {why ? <CardNote>{why}</CardNote> : null}
        <ProgressBar
          done={progress.finished}
          total={progress.total}
          label="Deliverables finished"
        />
      </CardBody>
      {deliverables.length > 0 ? (
        <List>
          {deliverables.map((deliverable) => (
            <DeliverableRow key={deliverable.id} deliverable={deliverable} today={today} />
          ))}
        </List>
      ) : null}
    </Card>
  );
}

/** Why the thing wasn't added, or may not have been, as one sentence or two. */
function addingFailed(thing: "goal" | "deliverable", error: Error): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  return error instanceof UnreachableError
    ? `The server didn't answer, so this ${thing} may already be saved. Check the list before you add it again.`
    : error.message;
}

/** The dialog that adds a goal. It stays open until the server has saved it. */
function AddGoal({ open, onClose, today }: { open: boolean; onClose: () => void; today: Day }) {
  const create = useCreateGoal();
  return (
    <GoalDialog
      open={open}
      title="Add goal"
      submitLabel="Add goal"
      today={today}
      pending={create.isPending}
      error={create.error ? addingFailed("goal", create.error) : undefined}
      onSave={(goal) => create.mutate(goal, { onSuccess: onClose })}
      onClose={onClose}
    />
  );
}

type AddDeliverableProps = {
  open: boolean;
  onClose: () => void;
  /** The goal that is picked at first. */
  goalId: number;
  /** The goals to pick from. */
  goals: GoalWithStatus[];
  today: Day;
};

/** The dialog that adds a deliverable. It stays open until the server has saved it. */
function AddDeliverable({ open, onClose, goalId, goals, today }: AddDeliverableProps) {
  const create = useCreateDeliverable();
  return (
    <DeliverableDialog
      open={open}
      title="Add deliverable"
      submitLabel="Add deliverable"
      start={{ goalId }}
      goals={goals}
      today={today}
      pending={create.isPending}
      error={create.error ? addingFailed("deliverable", create.error) : undefined}
      onSave={(deliverable) => create.mutate(deliverable, { onSuccess: onClose })}
      onClose={onClose}
    />
  );
}

/** Every goal: the active ones as cards, then the ones that are over, in a card for each status. */
export function GoalsScreen() {
  const { data: goals } = useSuspenseQuery(goalQueries.list());
  const { data: deliverables } = useSuspenseQuery(deliverableQueries.list());
  const now = route.useRouteContext({ select: (context) => context.now })();
  const today = dayOf(now);
  const active = goals.filter((goal) => goal.status === "active");
  // `opening` counts the times the dialog was opened, so that each starts empty.
  const [adding, setAdding] = useState({ open: false, opening: 0 });
  // The same for a deliverable, with the goal it was opened from. There is none before the first time.
  const [addingTo, setAddingTo] = useState<{ open: boolean; opening: number; goalId?: number }>({
    open: false,
    opening: 0,
  });

  return (
    <>
      <PageHeader
        title="Goals"
        eyebrow={quarterOf(now)}
        actions={
          <Button
            variant="primary"
            onClick={() => setAdding(({ opening }) => ({ open: true, opening: opening + 1 }))}
          >
            <Plus />
            Add goal
          </Button>
        }
      />
      <AddGoal
        key={`goal-${adding.opening}`}
        open={adding.open}
        onClose={() => setAdding(({ opening }) => ({ open: false, opening }))}
        today={today}
      />
      {addingTo.goalId === undefined ? null : (
        <AddDeliverable
          key={`deliverable-${addingTo.opening}`}
          open={addingTo.open}
          onClose={() => setAddingTo((last) => ({ ...last, open: false }))}
          goalId={addingTo.goalId}
          goals={active}
          today={today}
        />
      )}
      {active.length > 0 ? (
        <CardGrid>
          {active.map((goal) => (
            <ActiveGoal
              key={goal.id}
              goal={goal}
              deliverables={deliverables.filter(({ goalId }) => goalId === goal.id)}
              today={today}
              onAddDeliverable={() =>
                setAddingTo(({ opening }) => ({
                  open: true,
                  opening: opening + 1,
                  goalId: goal.id,
                }))
              }
            />
          ))}
        </CardGrid>
      ) : (
        <Card>
          <EmptyState>No active goals.</EmptyState>
        </Card>
      )}
      {groups.map(({ status, title }) => {
        const ended = goals.filter((goal) => goal.status === status);
        return ended.length > 0 ? (
          <Card key={status} title={title}>
            <List>
              {ended.map((goal) => (
                <ListRow
                  key={goal.id}
                  title={<GoalLink goal={goal} />}
                  detail={`by ${shortDay(goal.targetDate, today)} · ${goal.progress.finished} of ${goal.progress.total}`}
                  after={<StatusLabel status={status} />}
                />
              ))}
            </List>
          </Card>
        ) : null;
      })}
    </>
  );
}
