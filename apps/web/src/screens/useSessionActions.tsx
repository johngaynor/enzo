import type { Day, WorkSession } from "@enzo/shared";
import { Confirmation } from "@enzo/ui";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { useDeleteWorkSession } from "../api/workSessions.ts";
import { sessionTitle } from "../workTime.ts";
import { EditSession } from "./EditSession.tsx";
import type { useWriteFailures } from "./useWriteFailures.ts";

/** What a delete of this session takes away. */
function whatGoes(session: WorkSession, today: Day): string {
  const goes = `${sessionTitle(session, today)} will be deleted.`;
  return session.endedAt === null ? `${goes} You will then no longer be clocked in.` : goes;
}

/**
 * A dialog about one session. The session is kept as it was picked, since its row may
 * go meanwhile, and an edit sends only what differs from it.
 */
type Picked = { session?: WorkSession; open: boolean };

export type SessionActionsOptions = Pick<
  ReturnType<typeof useWriteFailures>,
  "clearFailures" | "showFailure"
> & { today: Day };

/**
 * All that John does with a session that is there: the dialog that edits it, and the
 * question before it is deleted. The screen renders `dialogs` once, outside its cards,
 * since a row may go while one is open.
 */
export function useSessionActions({ today, clearFailures, showFailure }: SessionActionsOptions) {
  // `opening` counts the times the dialog was opened, so that each starts afresh.
  const [editing, setEditing] = useState<Picked & { opening: number }>({ open: false, opening: 0 });
  const [deleting, setDeleting] = useState<Picked>({ open: false });
  const reachable = useReachable();
  const remove = useDeleteWorkSession();

  const deleteSession = ({ id }: WorkSession) =>
    showFailure(
      remove.mutateAsync(id),
      "The server didn't answer when you deleted the session. The list shows whether it was saved.",
    );

  const dialogs = (
    <>
      {editing.session ? (
        <EditSession
          key={`edit ${editing.opening}`}
          session={editing.session}
          open={editing.open}
          onSend={clearFailures}
          onClose={() => setEditing((last) => ({ ...last, open: false }))}
          today={today}
        />
      ) : null}
      {deleting.session ? (
        <Confirmation
          // It shows over the whole page, so it makes way for the unreachable screen.
          open={deleting.open && reachable}
          onOpenChange={(open) => setDeleting((last) => ({ ...last, open }))}
          title="Delete this session?"
          confirmLabel="Delete session"
          onConfirm={() => deleting.session && deleteSession(deleting.session)}
        >
          {whatGoes(deleting.session, today)}
        </Confirmation>
      ) : null}
    </>
  );

  return {
    /** Opens the dialog that edits this session. */
    edit: (session: WorkSession) =>
      setEditing(({ opening }) => ({ session, open: true, opening: opening + 1 })),
    askToDelete: (session: WorkSession) => setDeleting({ session, open: true }),
    /** Whether a delete waits for its answer. */
    deleting: remove.isPending,
    dialogs,
  };
}
