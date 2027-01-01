import { type Day, dayOf, type GoalPace, type GoalWithStatus } from "@enzo/shared";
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
import { goalQueries, useCreateGoal } from "../api/goals.ts";
import { UnreachableError } from "../api/http.ts";
import { quarterOf, shortDay } from "../days.ts";
import { GoalDialog } from "./GoalDialog.tsx";

const route = getRouteApi("/goals/");

const paces = { on_pace: "on-pace", off_pace: "off-pace" } as const satisfies Record<
  GoalPace,
  string
>;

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

function ActiveGoal({ goal, today }: { goal: GoalWithStatus; today: Day }) {
  const { why, progress, pace } = goal;
  return (
    <Card
      title={<GoalLink goal={goal} />}
      caption={`by ${shortDay(goal.targetDate, today)}`}
      status={pace && <StatusLabel status={paces[pace]} />}
    >
      <CardBody>
        {why ? <CardNote>{why}</CardNote> : null}
        <ProgressBar
          done={progress.finished}
          total={progress.total}
          label="Deliverables finished"
        />
      </CardBody>
    </Card>
  );
}

/** Why the goal wasn't added, or may not have been, as one sentence or two. */
function addingFailed(error: Error): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  return error instanceof UnreachableError
    ? "The server didn't answer, so this goal may already be saved. Check the list before you add it again."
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
      error={create.error ? addingFailed(create.error) : undefined}
      onSave={(goal) => create.mutate(goal, { onSuccess: onClose })}
      onClose={onClose}
    />
  );
}

/** Every goal: the active ones as cards, then the ones that are over, in a card for each status. */
export function GoalsScreen() {
  const { data: goals } = useSuspenseQuery(goalQueries.list());
  const now = route.useRouteContext({ select: (context) => context.now })();
  const today = dayOf(now);
  const active = goals.filter((goal) => goal.status === "active");
  // `opening` counts the times the dialog was opened, so that each starts empty.
  const [adding, setAdding] = useState({ open: false, opening: 0 });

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
        key={adding.opening}
        open={adding.open}
        onClose={() => setAdding(({ opening }) => ({ open: false, opening }))}
        today={today}
      />
      {active.length > 0 ? (
        <CardGrid>
          {active.map((goal) => (
            <ActiveGoal key={goal.id} goal={goal} today={today} />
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
