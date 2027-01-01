import type { GoalWithStatus } from "@enzo/shared";
import { useCreateDeliverable } from "../api/deliverables.ts";
import { DeliverableDialog } from "./DeliverableDialog.tsx";
import type { FormProps } from "./formProps.ts";
import { whyFailed } from "./writeFailed.ts";

type AddDeliverableProps = FormProps & {
  /** The goal that is picked at first. */
  goalId: number;
  /** The goals to pick from. */
  goals: GoalWithStatus[];
};

/** The dialog that adds a deliverable. It stays open until the server has saved it. */
export function AddDeliverable({
  open,
  today,
  onSend,
  onClose,
  goalId,
  goals,
}: AddDeliverableProps) {
  const create = useCreateDeliverable();
  return (
    <DeliverableDialog
      open={open}
      title="Add deliverable"
      submitLabel="Add deliverable"
      start={{ goalId }}
      goals={goals}
      today={today}
      pending={create.isPending}
      error={
        create.error
          ? whyFailed(
              create.error,
              "The server didn't answer, so this deliverable may already be saved. Check the list before you add it again.",
            )
          : undefined
      }
      onSave={(deliverable) => {
        onSend();
        create.mutate(deliverable, { onSuccess: onClose });
      }}
      onClose={onClose}
    />
  );
}
