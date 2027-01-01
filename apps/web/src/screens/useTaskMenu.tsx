import { type Day, dayAfter, type TaskWithHistory } from "@enzo/shared";
import {
  ArrowRight,
  Calendar,
  CalendarCheck,
  CalendarOff,
  Confirmation,
  Menu,
  type MenuItem,
  Pencil,
  useToast,
} from "@enzo/ui";
import { useRef, useState } from "react";
import { useReachable } from "../api/connection.ts";
import { type TaskToDelete, type TaskToMove, useDeleteTask, useMoveTask } from "../api/tasks.ts";
import { weekdayDay } from "../days.ts";
import { EditTaskDialog, type EditTaskDialogProps } from "./EditTaskDialog.tsx";
import { MoveTaskDialog } from "./MoveTaskDialog.tsx";
import { writeFailed } from "./writeFailed.ts";

/**
 * A dialog about one task, which is kept as it was picked. `opening` counts the
 * times it was opened, so that each starts afresh.
 */
type TaskDialog = { open: boolean; opening: number; task?: TaskWithHistory };

export type TaskMenuOptions = {
  /** The real one, also on the list of another day. */
  today: Day;
  /** Every deliverable, for the edit dialog to pick from. */
  deliverables: EditTaskDialogProps["deliverables"];
  /** The day whose own tasks the screen lists. A move to it needs no toast, since the list shows it. */
  shownDay?: Day;
  /**
   * Whether the screen lists its tasks whatever their day, as a deliverable's does.
   * The menu then has no items that move a task, since "Edit task" changes its day,
   * and an edit needs no toast, since the list shows the new day.
   */
  listsEveryDay?: boolean;
  /** Whether nothing can be changed any more. It closes what is open. */
  frozen?: boolean;
  /** Called before each write. */
  onWrite: () => void;
  /**
   * Told why a write failed that no dialog is open for, and the day whose list
   * the task was on, or `null` for the unplanned one. For an undo that is today.
   */
  onFailed: (line: string, day: Day | null) => void;
};

/**
 * The menu of a task's row, to edit, move and delete it, with the dialogs, the
 * confirmation and the toast that it leads to. The screen renders `dialogs` once,
 * outside its cards, since a row may go while one is open.
 */
export function useTaskMenu({
  today,
  deliverables,
  shownDay,
  listsEveryDay = false,
  frozen = false,
  onWrite,
  onFailed,
}: TaskMenuOptions) {
  const reachable = useReachable();
  const showToast = useToast();
  const [editing, setEditing] = useState<TaskDialog>({ open: false, opening: 0 });
  const [moving, setMoving] = useState<TaskDialog>({ open: false, opening: 0 });
  // What the confirmation asks about. It stays while the confirmation closes, which still names it.
  const [deleting, setDeleting] = useState<{ open: boolean; asked?: TaskToDelete }>({
    open: false,
  });
  // Closed for good, and not only hidden: the next day's list is open again.
  if (frozen && editing.open) {
    setEditing({ ...editing, open: false });
  }
  if (frozen && moving.open) {
    setMoving({ ...moving, open: false });
  }
  if (frozen && deleting.open) {
    setDeleting({ ...deleting, open: false });
  }

  // The day that the last saved move put a task on, by the task as its row had it. The row
  // has the old day until the lists are read again, and another move may be made by then.
  const movedTo = useRef(new WeakMap<TaskWithHistory, Day | null>());
  const undo = useMoveTask({
    // The task may be back where its row had it, so nothing kept holds any more.
    onSaved: () => {
      movedTo.current = new WeakMap();
    },
    // Where the task went may not be on this screen, so its own card can't say it.
    onFailed: (error, { task }) => onFailed(writeFailed(error, task.title, "moved"), today),
  });
  /** Says where a task went, unless it is where it was or on the day shown. */
  const sayMoved = (saved: TaskWithHistory, { task }: Pick<TaskToMove, "task">) => {
    const from = movedTo.current.get(task);
    // Kept as `null`, it was unplanned. Not kept, it is where its row had it.
    const before = from === undefined ? task.day : from;
    movedTo.current.set(task, saved.day);
    if (saved.day === before || saved.day === shownDay) {
      return;
    }
    const place = saved.day === null ? "unplanned" : weekdayDay(saved.day, today);
    showToast({
      // An edit may have given it a new title too.
      text: `${saved.title} moved to ${place}.`,
      action: {
        label: "Undo move",
        onSelect: () => {
          onWrite();
          undo.mutate({ task: saved, day: before });
        },
      },
    });
  };
  const move = useMoveTask({
    onSaved: sayMoved,
    onFailed: (error, { task }) => onFailed(writeFailed(error, task.title, "moved"), task.day),
  });
  const moveTo = (task: TaskWithHistory, day: Day | null) => {
    onWrite();
    move.mutate({ task, day });
  };
  const remove = useDeleteTask({
    onFailed: (error, { task, day }) => onFailed(writeFailed(error, task.title, "deleted"), day),
  });

  const movesOf = (task: TaskWithHistory): MenuItem[] => [
    ...(task.day === null
      ? [{ label: "Plan for today", icon: <CalendarCheck />, onSelect: () => moveTo(task, today) }]
      : []),
    {
      label: "Move to tomorrow",
      icon: <ArrowRight />,
      onSelect: () => moveTo(task, dayAfter(today)),
    },
    {
      label: "Move to another day",
      icon: <Calendar />,
      onSelect: () => setMoving(({ opening }) => ({ task, open: true, opening: opening + 1 })),
    },
    ...(task.day === null
      ? []
      : [
          { label: "Move to unplanned", icon: <CalendarOff />, onSelect: () => moveTo(task, null) },
        ]),
  ];
  const itemsOf = (task: TaskWithHistory): MenuItem[] => [
    {
      label: "Edit task",
      icon: <Pencil />,
      onSelect: () => setEditing(({ opening }) => ({ task, open: true, opening: opening + 1 })),
    },
    ...(listsEveryDay ? [] : movesOf(task)),
    {
      label: "Delete task",
      destructive: true,
      onSelect: () => setDeleting({ open: true, asked: { task, day: task.day } }),
    },
  ];

  const dialogs = (
    <>
      {editing.task ? (
        <EditTaskDialog
          key={`edit ${editing.opening}`}
          task={editing.task}
          deliverables={deliverables}
          open={editing.open}
          today={today}
          onSend={onWrite}
          onSaved={(saved, edit) => {
            // Without a day it moved nothing, though the task may have been moved elsewhere meanwhile.
            if (edit.fields.day !== undefined && !listsEveryDay) {
              sayMoved(saved, edit);
            }
          }}
          onClose={() => setEditing((last) => ({ ...last, open: false }))}
        />
      ) : null}
      {moving.task ? (
        <MoveTaskDialog
          key={`move ${moving.opening}`}
          task={moving.task}
          open={moving.open}
          today={today}
          onSend={onWrite}
          onSaved={sayMoved}
          onClose={() => setMoving((last) => ({ ...last, open: false }))}
        />
      ) : null}
      {deleting.asked ? (
        <Confirmation
          // It shows over the whole page, so it makes way for the unreachable screen.
          open={deleting.open && reachable}
          onOpenChange={(open) => setDeleting((last) => ({ ...last, open }))}
          title="Delete this task?"
          confirmLabel="Delete task"
          onConfirm={() => {
            if (deleting.asked) {
              onWrite();
              remove.mutate(deleting.asked);
            }
          }}
        >
          {`${deleting.asked.task.title} will be deleted. Past snapshots do not change.`}
        </Confirmation>
      ) : null}
    </>
  );

  return {
    menuOf: (task: TaskWithHistory) => (
      <Menu label={`Open the menu for ${task.title}`} items={itemsOf(task)} />
    ),
    moveTo,
    dialogs,
  };
}
