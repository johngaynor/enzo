import type { GoalWithStatus } from "@enzo/shared";
import { useEditGoal } from "../api/goals.ts";
import { fieldsToSend } from "./fieldsToSend.ts";
import type { FormProps } from "./formProps.ts";
import { GoalDialog } from "./GoalDialog.tsx";
import { whyFailed } from "./writeFailed.ts";

type EditGoalProps = FormProps & { goal: GoalWithStatus };

/** The dialog that edits a goal, filled in with how it is. It stays open until the server has saved it. */
export function EditGoal({ goal, open, today, onSend, onClose }: EditGoalProps) {
  const edit = useEditGoal();
  return (
    <GoalDialog
      open={open}
      title="Edit goal"
      submitLabel="Save goal"
      start={goal}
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
        onSend();
        const saved = { ...goal, why: goal.why || null };
        edit.mutate(
          { id: goal.id, ...fieldsToSend(form, saved, edit.variables) },
          { onSuccess: onClose },
        );
      }}
      onClose={onClose}
    />
  );
}
