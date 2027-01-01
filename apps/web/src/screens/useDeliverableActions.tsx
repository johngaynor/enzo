import type { Day, DeliverableWithState, GoalWithStatus } from "@enzo/shared";
import { Checkbox, Confirmation, Menu, Pencil, useToast } from "@enzo/ui";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import {
  useDeleteDeliverable,
  useDeliverablesBeingWritten,
  useFinishDeliverable,
  useReopenDeliverable,
} from "../api/deliverables.ts";
import { AddDeliverable } from "./AddDeliverable.tsx";
import { EditDeliverable } from "./EditDeliverable.tsx";
import type { useWriteFailures } from "./useWriteFailures.ts";

/** A dialog about one deliverable, which is kept as it was picked, since its row may go meanwhile. */
type Picked = { deliverable?: DeliverableWithState; open: boolean };

export type DeliverableActionsOptions = Pick<
  ReturnType<typeof useWriteFailures>,
  "clearFailures" | "showFailure"
> & {
  today: Day;
  /** The goals to pick from. */
  goals: GoalWithStatus[];
  /** What the screen says once the server is back, after a write that got no answer. Left out, it points to the list. */
  unanswered?: { finish: string; reopen: string; delete: string };
  /** Called once a deliverable is deleted, unless John has left the screen by then. */
  onDeleted?: () => void;
};

const checkTheList = {
  finish:
    "The server didn't answer, so the deliverable may already be finished. Check the list before you finish it again.",
  reopen:
    "The server didn't answer, so the deliverable may already be reopened. Check the list before you reopen it again.",
  delete:
    "The server didn't answer, so the deliverable may already be deleted. Check the list before you delete it again.",
};

/**
 * All that John does with deliverables: the box and the menu of each row in a list, the
 * same actions for the buttons of a deliverable's own screen, and the dialogs, the
 * confirmation and the toast that they lead to. The screen renders `dialogs` once,
 * outside its cards, since a row may go while one is open.
 */
export function useDeliverableActions({
  today,
  goals,
  unanswered = checkTheList,
  onDeleted,
  clearFailures,
  showFailure,
}: DeliverableActionsOptions) {
  // `opening` counts the times the dialog was opened, so that each starts empty. `goalId` is
  // the goal it was opened from. There is none before the first time.
  const [adding, setAdding] = useState<{ open: boolean; opening: number; goalId?: number }>({
    open: false,
    opening: 0,
  });
  const [editing, setEditing] = useState<Picked & { opening: number }>({ open: false, opening: 0 });
  const [deleting, setDeleting] = useState<Picked>({ open: false });
  const reachable = useReachable();
  const remove = useDeleteDeliverable();
  const finish = useFinishDeliverable();
  const reopen = useReopenDeliverable();
  const idsBeingWritten = useDeliverablesBeingWritten();
  const showToast = useToast();

  const beingWritten = (deliverable: DeliverableWithState) =>
    idsBeingWritten.includes(deliverable.id);

  const edit = (deliverable: DeliverableWithState) =>
    setEditing(({ opening }) => ({ deliverable, open: true, opening: opening + 1 }));

  const askToDelete = (deliverable: DeliverableWithState) =>
    setDeleting({ deliverable, open: true });

  const deleteDeliverable = (deliverable: DeliverableWithState) =>
    showFailure(remove.mutateAsync(deliverable.id, { onSuccess: onDeleted }), unanswered.delete);

  const reopenDeliverable = (deliverable: DeliverableWithState) =>
    showFailure(reopen.mutateAsync(deliverable.id), unanswered.reopen);

  const finishDeliverable = (deliverable: DeliverableWithState) =>
    showFailure(finish.mutateAsync(deliverable.id), unanswered.finish);

  const finishFromList = (deliverable: DeliverableWithState) =>
    showFailure(
      finish.mutateAsync(deliverable.id).then(() =>
        // Its goal may be achieved now, which takes the box to untick off the Goals screen.
        showToast({
          text: `${deliverable.title} finished.`,
          action: { label: "Reopen deliverable", onSelect: () => reopenDeliverable(deliverable) },
        }),
      ),
      unanswered.finish,
    );

  const dialogs = (
    <>
      {adding.goalId === undefined ? null : (
        <AddDeliverable
          key={`add ${adding.opening}`}
          open={adding.open}
          onSend={clearFailures}
          onClose={() => setAdding((last) => ({ ...last, open: false }))}
          goalId={adding.goalId}
          goals={goals}
          today={today}
        />
      )}
      {editing.deliverable ? (
        <EditDeliverable
          key={`edit ${editing.opening}`}
          deliverable={editing.deliverable}
          open={editing.open}
          onSend={clearFailures}
          onClose={() => setEditing((last) => ({ ...last, open: false }))}
          goals={goals}
          today={today}
        />
      ) : null}
      {deleting.deliverable ? (
        <Confirmation
          // It shows over the whole page, so it makes way for the unreachable screen.
          open={deleting.open && reachable}
          onOpenChange={(open) => setDeleting((last) => ({ ...last, open }))}
          title="Delete this deliverable?"
          confirmLabel="Delete deliverable"
          onConfirm={() => deleting.deliverable && deleteDeliverable(deleting.deliverable)}
        >
          {`${deleting.deliverable.title} will be deleted. Its tasks stay as standalone tasks.`}
        </Confirmation>
      ) : null}
    </>
  );

  return {
    /** Opens the dialog that adds a deliverable, with this goal picked. */
    addTo: (goalId: number) =>
      setAdding(({ opening }) => ({ open: true, opening: opening + 1, goalId })),
    boxOf: (deliverable: DeliverableWithState) => (
      // It shows what the server last said, so it changes only once the screen's data is read again.
      <Checkbox
        label={deliverable.title}
        checked={deliverable.state === "finished"}
        disabled={beingWritten(deliverable)}
        onCheckedChange={(finished) => (finished ? finishFromList : reopenDeliverable)(deliverable)}
      />
    ),
    menuOf: (deliverable: DeliverableWithState) => (
      <Menu
        label={`Open the menu for ${deliverable.title}`}
        items={[
          {
            label: "Edit deliverable",
            icon: <Pencil />,
            onSelect: () => edit(deliverable),
          },
          {
            label: "Delete deliverable",
            destructive: true,
            onSelect: () => askToDelete(deliverable),
          },
        ]}
      />
    ),
    /** Finishes it with no toast, for a screen whose own button undoes that. */
    finish: finishDeliverable,
    reopen: reopenDeliverable,
    /** Opens the dialog that edits this deliverable. */
    edit,
    askToDelete,
    /** Whether a delete waits for its answer. */
    deleting: remove.isPending,
    /** Whether this deliverable is being finished or reopened now. */
    beingWritten,
    dialogs,
  };
}
