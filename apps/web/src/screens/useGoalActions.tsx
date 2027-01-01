import type { Day, GoalWithStatus } from "@enzo/shared";
import { Confirmation } from "@enzo/ui";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { useDeleteGoal, useDropGoal } from "../api/goals.ts";
import { EditGoal } from "./EditGoal.tsx";
import type { useWriteFailures } from "./useWriteFailures.ts";

/** What a delete of this goal takes with it, and what stays. */
function whatGoes({ title, progress: { total } }: GoalWithStatus): string {
  if (total === 0) {
    return `${title} will be deleted.`;
  }
  return total === 1
    ? `${title} and its 1 deliverable will be deleted. Its tasks stay as standalone tasks.`
    : `${title} and its ${total} deliverables will be deleted. Their tasks stay as standalone tasks.`;
}

/**
 * A dialog about one goal. The goal is kept as it was picked, since its card may go
 * meanwhile, and an edit sends only what differs from it.
 */
type Picked = { goal?: GoalWithStatus; open: boolean };

export type GoalActionsOptions = Pick<
  ReturnType<typeof useWriteFailures>,
  "clearFailures" | "showFailure"
> & {
  today: Day;
  /** What the screen says once the server is back, after a drop or a delete that got no answer. */
  unanswered: { drop: string; delete: string };
  /** Called once a goal is deleted, unless John has left the screen by then. */
  onDeleted?: () => void;
};

/**
 * All that John does with a goal that is there: the dialog that edits it, and the
 * questions before it is dropped or deleted. The screen renders `dialogs` once, outside
 * its cards, since a card may go while one is open.
 */
export function useGoalActions({
  today,
  unanswered,
  onDeleted,
  clearFailures,
  showFailure,
}: GoalActionsOptions) {
  // `opening` counts the times the dialog was opened, so that each starts afresh.
  const [editing, setEditing] = useState<Picked & { opening: number }>({ open: false, opening: 0 });
  const [dropping, setDropping] = useState<Picked>({ open: false });
  const [deleting, setDeleting] = useState<Picked>({ open: false });
  const reachable = useReachable();
  const drop = useDropGoal();
  const remove = useDeleteGoal();

  const dropGoal = (goal: GoalWithStatus) =>
    showFailure(drop.mutateAsync(goal.id), unanswered.drop);

  const deleteGoal = (goal: GoalWithStatus) =>
    showFailure(remove.mutateAsync(goal.id, { onSuccess: onDeleted }), unanswered.delete);

  const dialogs = (
    <>
      {editing.goal ? (
        <EditGoal
          key={`edit ${editing.opening}`}
          goal={editing.goal}
          open={editing.open}
          onSend={clearFailures}
          onClose={() => setEditing((last) => ({ ...last, open: false }))}
          today={today}
        />
      ) : null}
      {dropping.goal ? (
        <Confirmation
          // It shows over the whole page, so it makes way for the unreachable screen.
          open={dropping.open && reachable}
          onOpenChange={(open) => setDropping((last) => ({ ...last, open }))}
          title="Drop this goal?"
          confirmLabel="Drop goal"
          destructive={false}
          onConfirm={() => dropping.goal && dropGoal(dropping.goal)}
        >
          {`${dropping.goal.title} leaves the active list and stays in the records as dropped.`}
        </Confirmation>
      ) : null}
      {deleting.goal ? (
        <Confirmation
          open={deleting.open && reachable}
          onOpenChange={(open) => setDeleting((last) => ({ ...last, open }))}
          title="Delete this goal?"
          confirmLabel="Delete goal"
          onConfirm={() => deleting.goal && deleteGoal(deleting.goal)}
          alternative={
            deleting.goal.status === "active"
              ? { label: "Drop goal", onSelect: () => deleting.goal && dropGoal(deleting.goal) }
              : undefined
          }
        >
          <p>{whatGoes(deleting.goal)}</p>
          {deleting.goal.status === "active" ? (
            <p>To keep the goal in the records, drop it instead.</p>
          ) : null}
        </Confirmation>
      ) : null}
    </>
  );

  return {
    /** Opens the dialog that edits this goal. */
    edit: (goal: GoalWithStatus) =>
      setEditing(({ opening }) => ({ goal, open: true, opening: opening + 1 })),
    askToDrop: (goal: GoalWithStatus) => setDropping({ goal, open: true }),
    askToDelete: (goal: GoalWithStatus) => setDeleting({ goal, open: true }),
    /** Whether a delete waits for its answer. */
    deleting: remove.isPending,
    dialogs,
  };
}
