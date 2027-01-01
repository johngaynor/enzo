import { type Day, type DeliverableWithState, dayOf, type GoalWithStatus } from "@enzo/shared";
import {
  Ban,
  Button,
  Card,
  CardBody,
  CardGrid,
  CardNote,
  EmptyState,
  ErrorMessage,
  List,
  ListRow,
  Menu,
  PageHeader,
  Pencil,
  Plus,
  ProgressBar,
  StatusLabel,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries, useCreateGoal } from "../api/goals.ts";
import { quarterOf, shortDay } from "../days.ts";
import { DeliverableRow } from "./DeliverableRow.tsx";
import type { FormProps } from "./formProps.ts";
import { GoalDialog } from "./GoalDialog.tsx";
import { paces } from "./statuses.ts";
import { useDeliverableActions } from "./useDeliverableActions.tsx";
import { useGoalActions } from "./useGoalActions.tsx";
import { useWriteFailures } from "./useWriteFailures.ts";
import { whyFailed } from "./writeFailed.ts";

const route = getRouteApi("/goals/");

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

type GoalMenuProps = {
  goal: GoalWithStatus;
  onEdit: () => void;
  /** Left out for a goal that is over, which is in the records already. */
  onDrop?: () => void;
  onDelete: () => void;
};

function GoalMenu({ goal, onEdit, onDrop, onDelete }: GoalMenuProps) {
  return (
    <Menu
      label={`Open the menu for ${goal.title}`}
      items={[
        { label: "Edit goal", icon: <Pencil />, onSelect: onEdit },
        ...(onDrop ? [{ label: "Drop goal", icon: <Ban />, onSelect: onDrop }] : []),
        { label: "Delete goal", destructive: true, onSelect: onDelete },
      ]}
    />
  );
}

type ActiveGoalProps = GoalMenuProps &
  Pick<ReturnType<typeof useDeliverableActions>, "boxOf" | "menuOf"> & {
    /** The goal's own, in the order the API gives. */
    deliverables: DeliverableWithState[];
    today: Day;
    onAddDeliverable: () => void;
  };

function ActiveGoal({
  deliverables,
  today,
  boxOf,
  menuOf,
  onAddDeliverable,
  ...menu
}: ActiveGoalProps) {
  const { goal } = menu;
  const { why, progress, pace } = goal;
  return (
    <Card
      title={<GoalLink goal={goal} />}
      caption={`by ${shortDay(goal.targetDate, today)}`}
      status={pace && <StatusLabel status={paces[pace]} />}
      actions={<GoalMenu {...menu} />}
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
            <DeliverableRow
              key={deliverable.id}
              deliverable={deliverable}
              today={today}
              before={boxOf(deliverable)}
              menu={menuOf(deliverable)}
            />
          ))}
        </List>
      ) : null}
    </Card>
  );
}

/** The dialog that adds a goal. It stays open until the server has saved it. */
function AddGoal({ open, today, onSend, onClose }: FormProps) {
  const create = useCreateGoal();
  return (
    <GoalDialog
      open={open}
      title="Add goal"
      submitLabel="Add goal"
      today={today}
      pending={create.isPending}
      error={
        create.error
          ? whyFailed(
              create.error,
              "The server didn't answer, so this goal may already be saved. Check the list before you add it again.",
            )
          : undefined
      }
      onSave={(goal) => {
        onSend();
        create.mutate(goal, { onSuccess: onClose });
      }}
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
  const { failures, clearFailures, showFailure } = useWriteFailures();
  const { addTo, boxOf, menuOf, dialogs } = useDeliverableActions({
    today,
    goals: active,
    clearFailures,
    showFailure,
  });

  const {
    edit,
    askToDrop,
    askToDelete,
    dialogs: goalDialogs,
  } = useGoalActions({
    today,
    unanswered: {
      drop: "The server didn't answer, so the goal may already be dropped. Check the list before you drop it again.",
      delete:
        "The server didn't answer, so the goal may already be deleted. Check the list before you delete it again.",
    },
    clearFailures,
    showFailure,
  });

  return (
    <>
      <PageHeader
        title="Goals"
        eyebrow={quarterOf(today)}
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
      {failures.map((line) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
      <AddGoal
        key={`goal-${adding.opening}`}
        open={adding.open}
        onSend={clearFailures}
        onClose={() => setAdding(({ opening }) => ({ open: false, opening }))}
        today={today}
      />
      {dialogs}
      {goalDialogs}
      {active.length > 0 ? (
        <CardGrid>
          {active.map((goal) => (
            <ActiveGoal
              key={goal.id}
              goal={goal}
              deliverables={deliverables.filter(({ goalId }) => goalId === goal.id)}
              today={today}
              boxOf={boxOf}
              menuOf={menuOf}
              onAddDeliverable={() => addTo(goal.id)}
              onEdit={() => edit(goal)}
              onDrop={() => askToDrop(goal)}
              onDelete={() => askToDelete(goal)}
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
                  after={
                    <>
                      <StatusLabel status={status} />
                      <GoalMenu
                        goal={goal}
                        onEdit={() => edit(goal)}
                        onDelete={() => askToDelete(goal)}
                      />
                    </>
                  }
                />
              ))}
            </List>
          </Card>
        ) : null;
      })}
    </>
  );
}
