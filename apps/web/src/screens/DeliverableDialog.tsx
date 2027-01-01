import {
  type Day,
  type Deliverable,
  DUE_BEFORE_START,
  type Goal,
  isDueOnOrAfterStart,
  type NewDeliverable,
} from "@enzo/shared";
import { Button, DatePicker, Dialog, ErrorMessage, Select, TextArea, TextField } from "@enzo/ui";
import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";

export type DeliverableDialogProps = {
  open: boolean;
  /** What the dialog does, such as "Add deliverable". */
  title: string;
  submitLabel: string;
  /** What the fields hold at first. One that is left out starts empty. */
  start: Pick<Deliverable, "goalId"> &
    Partial<Pick<Deliverable, "title" | "startDate" | "dueDate" | "notes">>;
  /** The goals to pick from. The list stays as it was when the dialog was mounted. */
  goals: Pick<Goal, "id" | "title">[];
  today: Day;
  /** Whether a save waits for its answer. The dialog can't be changed or closed meanwhile. */
  pending: boolean;
  /** Why the last save failed. */
  error?: string;
  /** Gets the deliverable once it has a title and two dates that fit. */
  onSave: (deliverable: NewDeliverable) => void;
  onClose: () => void;
};

/** What is wrong with the due date, if anything. */
function dueDateError(startDate: Day, dueDate: Day): string | undefined {
  if (!dueDate) {
    return "Pick a due date.";
  }
  return startDate && !isDueOnOrAfterStart({ startDate, dueDate })
    ? `${DUE_BEFORE_START}.`
    : undefined;
}

/**
 * The form for a deliverable, in a dialog. It keeps what was typed for as long as
 * it is mounted, so give it a new `key` for each opening that should start afresh.
 */
export function DeliverableDialog({
  open,
  title,
  submitLabel,
  start,
  goals,
  today,
  pending,
  error,
  onSave,
  onClose,
}: DeliverableDialogProps) {
  const [first] = useState({
    title: start.title ?? "",
    goalId: start.goalId,
    startDate: start.startDate ?? "",
    dueDate: start.dueDate ?? "",
    notes: start.notes ?? "",
  });
  // A goal that is no longer active after a refresh would leave the picked one without a name.
  const [options] = useState(() =>
    goals.map((goal) => ({ value: String(goal.id), label: goal.title })),
  );
  const [draft, setDraft] = useState(first);
  const [submitted, setSubmitted] = useState(false);
  const reachable = useReachable();
  const change = (part: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...part }));

  const deliverable = {
    ...draft,
    title: draft.title.trim(),
    notes: draft.notes.trim() || null,
  };
  const errors = {
    title: deliverable.title ? undefined : "Enter a title.",
    startDate: draft.startDate ? undefined : "Pick a start date.",
    dueDate: dueDateError(draft.startDate, draft.dueDate),
  };
  const unsaved =
    draft.title !== first.title ||
    draft.goalId !== first.goalId ||
    draft.startDate !== first.startDate ||
    draft.dueDate !== first.dueDate ||
    draft.notes !== first.notes;

  // Nothing typed is lost by going back. A reload gets the browser's own question.
  useBlocker({ shouldBlockFn: () => true, disabled: !(open && unsaved) });

  const close = () => {
    if (!pending) {
      onClose();
    }
  };

  const submit = () => {
    setSubmitted(true);
    if (!pending && !errors.title && !errors.startDate && !errors.dueDate) {
      onSave(deliverable);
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
        error={submitted ? errors.title : undefined}
      />
      <Select
        label="Goal"
        options={options}
        value={String(draft.goalId)}
        onValueChange={(next) => change({ goalId: Number(next) })}
        disabled={pending}
      />
      <DatePicker
        label="Start date"
        today={today}
        value={draft.startDate}
        onValueChange={(next) => change({ startDate: next })}
        disabled={pending}
        error={submitted ? errors.startDate : undefined}
      />
      <DatePicker
        label="Due date"
        today={today}
        value={draft.dueDate}
        onValueChange={(next) => change({ dueDate: next })}
        disabled={pending}
        error={submitted ? errors.dueDate : undefined}
      />
      <TextArea
        label="Notes (optional)"
        rows={2}
        value={draft.notes}
        onChange={(event) => change({ notes: event.target.value })}
        disabled={pending}
      />
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
    </Dialog>
  );
}
