import {
  type Day,
  isEndOnOrAfterStart,
  type NewWorkSession,
  SESSION_END_BEFORE_START,
} from "@enzo/shared";
import { Button, DatePicker, Dialog, ErrorMessage, TimeField } from "@enzo/ui";
import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { momentAt } from "../days.ts";

/** What the fields hold: days, and local times such as "13:05", or empty text for no time. */
type SessionDraft = { startDay: Day; startTime: string; endDay: Day; endTime: string };

export type SessionDialogProps = {
  open: boolean;
  /** What the dialog does, such as "Add session". */
  title: string;
  submitLabel: string;
  /** What the fields hold at first. */
  start: SessionDraft;
  today: Day;
  /** Whether a save waits for its answer. The dialog can't be changed or closed meanwhile. */
  pending: boolean;
  /** Why the last save failed. */
  error?: string;
  /** Gets the session once it has two times, and its end isn't before its start. */
  onSave: (session: NewWorkSession) => void;
  onClose: () => void;
};

const momentText = (day: Day, time: string) => momentAt(day, time).toISOString();

/**
 * The form for a finished session, in a dialog. It keeps what was typed for as long
 * as it is mounted, so give it a new `key` for each opening that should start afresh.
 */
export function SessionDialog({
  open,
  title,
  submitLabel,
  start,
  today,
  pending,
  error,
  onSave,
  onClose,
}: SessionDialogProps) {
  const [first] = useState(start);
  const [draft, setDraft] = useState(first);
  const [submitted, setSubmitted] = useState(false);
  const reachable = useReachable();
  const change = (part: Partial<SessionDraft>) => setDraft((now) => ({ ...now, ...part }));

  const { startDay, startTime, endDay, endTime } = draft;
  const session =
    startTime && endTime
      ? { startedAt: momentText(startDay, startTime), endedAt: momentText(endDay, endTime) }
      : undefined;
  const endsFirst = session !== undefined && !isEndOnOrAfterStart(session);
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
    if (!pending && session && !endsFirst) {
      onSave(session);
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
        onValueChange={(next) =>
          change(endDay === startDay ? { startDay: next, endDay: next } : { startDay: next })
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
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
    </Dialog>
  );
}
