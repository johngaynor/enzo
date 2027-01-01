import type { DeliverableWithState, GoalWithStatus } from "@enzo/shared";
import { useEditDeliverable } from "../api/deliverables.ts";
import { DeliverableDialog } from "./DeliverableDialog.tsx";
import { fieldsToSend } from "./fieldsToSend.ts";
import type { FormProps } from "./formProps.ts";
import { whyFailed } from "./writeFailed.ts";

type EditDeliverableProps = FormProps & {
  deliverable: DeliverableWithState;
  /** The goals to pick from. */
  goals: GoalWithStatus[];
};

/** The dialog that edits a deliverable, filled in with how it is. It stays open until the server has saved it. */
export function EditDeliverable({
  deliverable,
  goals,
  open,
  today,
  onSend,
  onClose,
}: EditDeliverableProps) {
  const edit = useEditDeliverable();
  return (
    <DeliverableDialog
      open={open}
      title="Edit deliverable"
      submitLabel="Save deliverable"
      start={deliverable}
      goals={goals}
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
        const saved = { ...deliverable, notes: deliverable.notes || null };
        edit.mutate(
          { id: deliverable.id, ...fieldsToSend(form, saved, edit.variables) },
          { onSuccess: onClose },
        );
      }}
      onClose={onClose}
    />
  );
}
