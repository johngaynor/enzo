import { dayOf, type WorkSession } from "@enzo/shared";
import { useToast } from "@enzo/ui";
import { useEditWorkSession } from "../api/workSessions.ts";
import { weekdayDay } from "../days.ts";
import { touchesToday } from "../workTime.ts";
import { fieldsToSend } from "./fieldsToSend.ts";
import type { FormProps } from "./formProps.ts";
import { SessionDialog } from "./SessionDialog.tsx";
import { whyFailed } from "./writeFailed.ts";

type EditSessionProps = FormProps & { session: WorkSession };

/** The dialog that edits a session, filled in with how it is. It stays open until the server has saved it. */
export function EditSession({ session, open, today, onSend, onClose }: EditSessionProps) {
  const edit = useEditWorkSession();
  const showToast = useToast();

  const onSaved = ({ startedAt, endedAt }: WorkSession) => {
    onClose();
    // The screen lists only today's sessions, so it can't show this one any more.
    if (endedAt !== null && !touchesToday({ startedAt, endedAt }, today)) {
      showToast({ text: `Session moved to ${weekdayDay(dayOf(new Date(startedAt)), today)}.` });
    }
  };

  return (
    <SessionDialog
      open={open}
      title="Edit session"
      submitLabel="Save session"
      session={session}
      today={today}
      pending={edit.isPending}
      error={
        edit.error
          ? whyFailed(
              edit.error,
              "The server didn't answer, so this change may already be saved. You can save it again.",
            )
          : undefined
      }
      onSave={(form) => {
        const saved = { startedAt: session.startedAt, endedAt: session.endedAt ?? undefined };
        const fields = fieldsToSend(form, saved, edit.variables);
        if (Object.keys(fields).length === 0) {
          onClose();
          return;
        }
        onSend();
        edit.mutate({ id: session.id, ...fields }, { onSuccess: onSaved });
      }}
      onClose={onClose}
    />
  );
}
