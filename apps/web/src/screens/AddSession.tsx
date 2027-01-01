import { dayOf, type WorkSession } from "@enzo/shared";
import { useToast } from "@enzo/ui";
import { useAddWorkSession } from "../api/workSessions.ts";
import { weekdayDay } from "../days.ts";
import { touchesToday } from "../workTime.ts";
import type { FormProps } from "./formProps.ts";
import { SessionDialog } from "./SessionDialog.tsx";
import { whyFailed } from "./writeFailed.ts";

/** The dialog that adds a session by hand. It stays open until the server has saved it. */
export function AddSession({ open, today, onSend, onClose }: FormProps) {
  const add = useAddWorkSession();
  const showToast = useToast();

  const onAdded = ({ startedAt, endedAt }: WorkSession) => {
    onClose();
    // The screen lists only today's sessions, so it can't show this one.
    if (endedAt !== null && !touchesToday({ startedAt, endedAt }, today)) {
      showToast({ text: `Session added on ${weekdayDay(dayOf(new Date(startedAt)), today)}.` });
    }
  };

  return (
    <SessionDialog
      open={open}
      title="Add session"
      submitLabel="Add session"
      start={{ startDay: today, startTime: "", endDay: today, endTime: "" }}
      today={today}
      pending={add.isPending}
      error={
        add.error
          ? whyFailed(
              add.error,
              "The server didn't answer, so this session may already be saved. Check the list before you add it again.",
            )
          : undefined
      }
      onSave={(session) => {
        onSend();
        add.mutate(session, { onSuccess: onAdded });
      }}
      onClose={onClose}
    />
  );
}
