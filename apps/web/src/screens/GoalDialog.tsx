import type { Day, Goal, NewGoal } from "@enzo/shared";
import { Button, DatePicker, Dialog, ErrorMessage, TextArea, TextField } from "@enzo/ui";
import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";

export type GoalDialogProps = {
  open: boolean;
  /** What the dialog does, such as "Add goal". */
  title: string;
  submitLabel: string;
  /** What the fields hold at first. Without it they start empty. */
  start?: Pick<Goal, "title" | "why" | "targetDate">;
  today: Day;
  /** Whether a save waits for its answer. The dialog can't be changed or closed meanwhile. */
  pending: boolean;
  /** Why the last save failed. */
  error?: string;
  /** Gets the goal once it has a title and a target date. */
  onSave: (goal: NewGoal) => void;
  onClose: () => void;
};

/**
 * The form for a goal, in a dialog. It keeps what was typed for as long as it is
 * mounted, so give it a new `key` for each opening that should start afresh.
 */
export function GoalDialog({
  open,
  title,
  submitLabel,
  start,
  today,
  pending,
  error,
  onSave,
  onClose,
}: GoalDialogProps) {
  const [first] = useState({
    title: start?.title ?? "",
    why: start?.why ?? "",
    targetDate: start?.targetDate ?? "",
  });
  const [draft, setDraft] = useState(first);
  const [submitted, setSubmitted] = useState(false);
  const reachable = useReachable();
  const change = (part: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...part }));

  const goal = {
    title: draft.title.trim(),
    why: draft.why.trim() || null,
    targetDate: draft.targetDate,
  };
  const unsaved =
    draft.title !== first.title || draft.why !== first.why || draft.targetDate !== first.targetDate;

  // Nothing typed is lost by going back. A reload gets the browser's own question.
  useBlocker({ shouldBlockFn: () => true, disabled: !(open && unsaved) });

  const close = () => {
    if (!pending) {
      onClose();
    }
  };

  const submit = () => {
    setSubmitted(true);
    if (!pending && goal.title && goal.targetDate) {
      onSave(goal);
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
      <TextField
        label="Title"
        value={draft.title}
        onValueChange={(next) => change({ title: next })}
        disabled={pending}
        error={submitted && !goal.title ? "Enter a title." : undefined}
      />
      <TextArea
        label="Why (optional)"
        value={draft.why}
        onChange={(event) => change({ why: event.target.value })}
        disabled={pending}
      />
      <DatePicker
        label="Target date"
        today={today}
        value={draft.targetDate}
        onValueChange={(next) => change({ targetDate: next })}
        disabled={pending}
        error={submitted && !goal.targetDate ? "Pick a target date." : undefined}
      />
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
    </Dialog>
  );
}
