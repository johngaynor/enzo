import type { StressRatingWithContributors } from "@enzo/shared";
import { Confirmation } from "@enzo/ui";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { useDeleteStressRating } from "../api/stressRatings.ts";
import { timeOf } from "../days.ts";
import { EditCheckIn } from "./EditCheckIn.tsx";
import type { useWriteFailures } from "./useWriteFailures.ts";

/**
 * A dialog about one check-in. The check-in is kept as it was picked, since its row may
 * go meanwhile, and an edit sends only what differs from it.
 */
type Picked = { rating?: StressRatingWithContributors; open: boolean };

export type CheckInActionsOptions = Pick<
  ReturnType<typeof useWriteFailures>,
  "clearFailures" | "showFailure"
>;

/**
 * All that John does with a check-in that is there: the dialog that edits it, and the
 * question before it is deleted. The screen renders `dialogs` once, outside its cards,
 * since a row may go while one is open.
 */
export function useCheckInActions({ clearFailures, showFailure }: CheckInActionsOptions) {
  // `opening` counts the times the dialog was opened, so that each starts afresh.
  const [editing, setEditing] = useState<Picked & { opening: number }>({ open: false, opening: 0 });
  const [deleting, setDeleting] = useState<Picked>({ open: false });
  const reachable = useReachable();
  const remove = useDeleteStressRating();

  const deleteCheckIn = ({ id }: StressRatingWithContributors) =>
    showFailure(
      remove.mutateAsync(id),
      "The server didn't answer when you deleted the check-in. The list shows whether it was saved.",
    );

  const dialogs = (
    <>
      {editing.rating ? (
        <EditCheckIn
          key={`edit ${editing.opening}`}
          rating={editing.rating}
          open={editing.open}
          onSend={clearFailures}
          onClose={() => setEditing((last) => ({ ...last, open: false }))}
        />
      ) : null}
      {deleting.rating ? (
        <Confirmation
          // It shows over the whole page, so it makes way for the unreachable screen.
          open={deleting.open && reachable}
          onOpenChange={(open) => setDeleting((last) => ({ ...last, open }))}
          title="Delete this check-in?"
          confirmLabel="Delete check-in"
          onConfirm={() => deleting.rating && deleteCheckIn(deleting.rating)}
        >
          {`The check-in at ${timeOf(new Date(deleting.rating.ratedAt))}, level ${deleting.rating.level}, will be deleted.`}
        </Confirmation>
      ) : null}
    </>
  );

  return {
    /** Opens the dialog that edits this check-in. */
    edit: (rating: StressRatingWithContributors) =>
      setEditing(({ opening }) => ({ rating, open: true, opening: opening + 1 })),
    askToDelete: (rating: StressRatingWithContributors) => setDeleting({ rating, open: true }),
    dialogs,
  };
}
