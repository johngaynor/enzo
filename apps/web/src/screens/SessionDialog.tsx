import {
  type Day,
  dayOf,
  isEndOnOrAfterStart,
  type NewWorkSession,
  SESSION_END_BEFORE_START,
  type WorkSession,
} from "@enzo/shared";
import { Button, DatePicker, Dialog, ErrorMessage, TimeField } from "@enzo/ui";
import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { momentAt, timeOf } from "../days.ts";

/** A day, and a local time such as "13:05", or empty text for no time. */
type DayTime = { day: Day; time: string };

/** What the fields hold. The end isn't shown for a running session. */
type SessionDraft = { startDay: Day; startTime: string; endDay: Day; endTime: string };

/** Gets the times once all that the form asks for are there, and the end isn't before the start. */
type SaveProps =
  | { session?: undefined; onSave: (times: NewWorkSession) => void }
  | {
      /** The saved session that is edited. While it runs, the form asks only for its start. */
      session: WorkSession;
      /** A time that was left alone is the saved one, to the second. A running session has no `endedAt`. */
      onSave: (times: { startedAt: string; endedAt?: string }) => void;
    };

export type SessionDialogProps = SaveProps & {
  open: boolean;
  /** What the dialog does, such as "Add session". */
  title: string;
  submitLabel: string;
  today: Day;
  /** Whether a save waits for its answer. The dialog can't be changed or closed meanwhile. */
  pending: boolean;
  /** Why the last save failed. */
  error?: string;
  onClose: () => void;
};

/** What the fields hold at first: the times of the session, or no times, with both days today. */
function draftOf(session: WorkSession | undefined, today: Day): SessionDraft {
  const read = (moment: string | null | undefined): DayTime => {
    if (!moment) {
      return { day: today, time: "" };
    }
    const date = new Date(moment);
    return { day: dayOf(date), time: timeOf(date) };
  };
  const start = read(session?.startedAt);
  const end = read(session?.endedAt);
  return { startDay: start.day, startTime: start.time, endDay: end.day, endTime: end.time };
}

/**
 * The moment of a day and time. The fields hold whole minutes, so one that is as it was
 * at first is the saved moment, with its seconds. Without a time there is none.
 */
function momentText(
  now: DayTime,
  first: DayTime,
  saved: string | null | undefined,
): string | undefined {
  if (!now.time) {
    return undefined;
  }
  return saved && now.day === first.day && now.time === first.time
    ? saved
    : momentAt(now.day, now.time).toISOString();
}

/**
 * The form for a session, in a dialog. It keeps what was typed for as long as it is
 * mounted, so give it a new `key` for each opening that should start afresh.
 */
export function SessionDialog({
  open,
  title,
  submitLabel,
  session,
  today,
  pending,
  error,
  onSave,
  onClose,
}: SessionDialogProps) {
  const [first] = useState(() => draftOf(session, today));
  const [draft, setDraft] = useState(first);
  const [submitted, setSubmitted] = useState(false);
  const reachable = useReachable();
  const change = (part: Partial<SessionDraft>) => setDraft((now) => ({ ...now, ...part }));

  const { startDay, startTime, endDay, endTime } = draft;
  const running = session?.endedAt === null;
  const startedAt = momentText(
    { day: startDay, time: startTime },
    { day: first.startDay, time: first.startTime },
    session?.startedAt,
  );
  const endedAt = momentText(
    { day: endDay, time: endTime },
    { day: first.endDay, time: first.endTime },
    session?.endedAt,
  );
  const endsFirst = !isEndOnOrAfterStart({ startedAt, endedAt });
  const errors = {
    startTime: startTime ? undefined : "Enter a start time.",
    endTime: endTime
      ? endsFirst
        ? `${SESSION_END_BEFORE_START}.`
        : undefined
      : "Enter an end time.",
  };
  const unsaved =
    startDay !== first.startDay ||
    startTime !== first.startTime ||
    endDay !== first.endDay ||
    endTime !== first.endTime;

  // Nothing typed is lost by going back. A reload gets the browser's own question.
  useBlocker({ shouldBlockFn: () => true, disabled: !(open && unsaved) });

  const close = () => {
    if (!pending) {
      onClose();
    }
  };

  const submit = () => {
    setSubmitted(true);
    if (pending || !startedAt) {
      return;
    }
    if (session && running) {
      onSave({ startedAt });
    } else if (endedAt && !endsFirst) {
      onSave({ startedAt, endedAt });
    }
  };

  return (
    <Dialog
      // A dialog shows over the whole page, so it makes way for the unreachable
      // screen itself. The draft stays here, and is back with the dialog.
      open={open && reachable}
      onOpenChange={(next) => {
        if (!next) {
          close();
        }
      }}
      title={title}
      onSubmit={submit}
      actions={
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={pending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <DatePicker
        label="Start day"
        today={today}
        value={startDay}
        // Most sessions end on the day they start, so the end goes along until it differs.
        // A saved end on another day stays, also while the start day is picked to be the same.
        onValueChange={(next) =>
          change(
            first.endDay === first.startDay && endDay === startDay
              ? { startDay: next, endDay: next }
              : { startDay: next },
          )
        }
        disabled={pending}
      />
      <TimeField
        label="Start time"
        value={startTime}
        onValueChange={(next) => change({ startTime: next })}
        disabled={pending}
        error={submitted ? errors.startTime : undefined}
      />
      {running ? null : (
        <>
          <DatePicker
            label="End day"
            today={today}
            value={endDay}
            onValueChange={(next) => change({ endDay: next })}
            disabled={pending}
          />
          <TimeField
            label="End time"
            value={endTime}
            onValueChange={(next) => change({ endTime: next })}
            disabled={pending}
            error={submitted ? errors.endTime : undefined}
          />
        </>
      )}
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
    </Dialog>
  );
}
