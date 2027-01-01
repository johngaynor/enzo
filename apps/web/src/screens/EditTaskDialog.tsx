import { type Day, type Deliverable, dayAfter, type TaskWithHistory } from "@enzo/shared";
import { Button, DatePicker, Dialog, ErrorMessage, Select, TextField } from "@enzo/ui";
import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { type TaskToEdit, useEditTask } from "../api/tasks.ts";
import { weekdayDay } from "../days.ts";
import { fieldsToSend } from "./fieldsToSend.ts";
import { writeFailed } from "./writeFailed.ts";

/** The choices of a select that are no day and no deliverable. */
const PICK_A_DAY = "pick";
const NONE = "none";

export type EditTaskDialogProps = {
  /** The task as it was picked, since its row may change meanwhile. */
  task: TaskWithHistory;
  /** Every deliverable. The ones to pick from stay as they were when the dialog was mounted. */
  deliverables: Pick<Deliverable, "id" | "title" | "finishedOn">[];
  open: boolean;
  today: Day;
  /** Called as each save is sent. */
  onSend: () => void;
  /** Gets the task as the server saved it. */
  onSaved: (saved: TaskWithHistory, edit: TaskToEdit) => void;
  onClose: () => void;
};

/**
 * Asks for a task's title, day and deliverable, filled in with how they are, and
 * stays open until the server has saved them. Give it a new `key` for each opening.
 */
export function EditTaskDialog({
  task,
  deliverables,
  open,
  today,
  onSend,
  onSaved,
  onClose,
}: EditTaskDialogProps) {
  // Both stay as they were at the opening, so that midnight or a refresh changes no pick.
  const [namedDays] = useState(() => [today, dayAfter(today)]);
  const [deliverableOptions] = useState(() => [
    { value: NONE, label: "None" },
    ...deliverables
      .filter(({ id, finishedOn }) => finishedOn === null || id === task.deliverableId)
      .map(({ id, title }) => ({ value: String(id), label: title })),
  ]);
  const [title, setTitle] = useState(task.title);
  const [dayChoice, setDayChoice] = useState(() => {
    if (task.day === null) {
      return NONE;
    }
    return namedDays.includes(task.day) ? task.day : PICK_A_DAY;
  });
  const [pickedDay, setPickedDay] = useState(task.day ?? today);
  const [deliverableId, setDeliverableId] = useState(task.deliverableId);
  const [submitted, setSubmitted] = useState(false);
  const reachable = useReachable();
  const edit = useEditTask({ onSaved });
  const saving = edit.isPending;

  const dayOfChoice = dayChoice === PICK_A_DAY ? pickedDay : dayChoice;
  const day = dayChoice === NONE ? null : dayOfChoice;
  const form = { title: title.trim(), day, deliverableId };
  const unsaved = title !== task.title || day !== task.day || deliverableId !== task.deliverableId;

  // Going back would lose what was changed, or the reason if the server refuses.
  useBlocker({ shouldBlockFn: () => true, disabled: !(open && (saving || unsaved)) });

  const close = () => {
    if (!saving) {
      onClose();
    }
  };

  const submit = () => {
    // The button stays while the dialog fades out, when a press must not send anything.
    if (!open) {
      return;
    }
    setSubmitted(true);
    if (saving || !form.title) {
      return;
    }
    const fields = fieldsToSend(form, task, edit.variables?.fields);
    if (Object.keys(fields).length === 0) {
      onClose();
      return;
    }
    onSend();
    // It closes once the lists have been read again, so that the row never shows the old title.
    edit.mutate({ task, fields }, { onSuccess: onClose });
  };

  return (
    <Dialog
      // It shows over the whole page, so it makes way for the unreachable screen.
      open={open && reachable}
      onOpenChange={(next) => {
        if (!next) {
          close();
        }
      }}
      title="Edit task"
      onSubmit={submit}
      actions={
        <>
          <Button variant="ghost" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={saving}>
            Save task
          </Button>
        </>
      }
    >
      <TextField
        label="Title"
        value={title}
        onValueChange={setTitle}
        disabled={saving}
        error={submitted && !form.title ? "Enter a title." : undefined}
      />
      <Select
        label="Day"
        options={[
          ...namedDays.map((named) => ({ value: named, label: weekdayDay(named, today) })),
          { value: PICK_A_DAY, label: "Pick a day" },
          { value: NONE, label: "No day" },
        ]}
        value={dayChoice}
        onValueChange={setDayChoice}
        disabled={saving}
      />
      {dayChoice === PICK_A_DAY ? (
        <DatePicker
          label="Date"
          today={today}
          value={pickedDay}
          onValueChange={setPickedDay}
          disabled={saving}
        />
      ) : null}
      <Select
        label="Deliverable (optional)"
        options={deliverableOptions}
        value={deliverableId === null ? NONE : String(deliverableId)}
        onValueChange={(next) => setDeliverableId(next === NONE ? null : Number(next))}
        disabled={saving}
      />
      {edit.error ? (
        <ErrorMessage>{writeFailed(edit.error, task.title, "changed")}</ErrorMessage>
      ) : null}
    </Dialog>
  );
}
