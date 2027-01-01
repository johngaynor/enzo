import { type Day, dayAfter, type TaskWithHistory } from "@enzo/shared";
import { Button, DatePicker, Dialog, ErrorMessage } from "@enzo/ui";
import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { type TaskToMove, useMoveTask } from "../api/tasks.ts";
import { writeFailed } from "./writeFailed.ts";

export type MoveTaskDialogProps = {
  /** The task as it was picked, since its row goes as soon as the move is sent. */
  task: TaskWithHistory;
  open: boolean;
  today: Day;
  /** Called as each move is sent. */
  onSend: () => void;
  /** Gets the task as the server saved it. */
  onSaved: (saved: TaskWithHistory, move: TaskToMove) => void;
  onClose: () => void;
};

/**
 * Asks for the day to move a task to, tomorrow at first, and stays open until the
 * server has saved it. Give it a new `key` for each opening.
 */
export function MoveTaskDialog({
  task,
  open,
  today,
  onSend,
  onSaved,
  onClose,
}: MoveTaskDialogProps) {
  const [first] = useState(() => dayAfter(today));
  const [day, setDay] = useState(first);
  // Not the mutation's own, which change only once the lists have been read again.
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const reachable = useReachable();
  const move = useMoveTask({
    onSaved: (saved, input) => {
      onClose();
      onSaved(saved, input);
    },
    onFailed: (failure) => {
      setSaving(false);
      setError(writeFailed(failure, task.title, "moved"));
    },
  });

  // Going back would lose the picked day, or the reason if the server refuses.
  useBlocker({ shouldBlockFn: () => true, disabled: !(open && (saving || day !== first)) });

  const close = () => {
    if (!saving) {
      onClose();
    }
  };

  const submit = () => {
    // The button stays while the dialog fades out, when a press must not send anything.
    if (open && !saving) {
      setSaving(true);
      setError(undefined);
      onSend();
      move.mutate({ task, day });
    }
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
      title="Move task"
      onSubmit={submit}
      actions={
        <>
          <Button variant="ghost" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={saving}>
            Move task
          </Button>
        </>
      }
    >
      <DatePicker label="Day" today={today} value={day} onValueChange={setDay} disabled={saving} />
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
    </Dialog>
  );
}
