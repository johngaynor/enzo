import type { AnswerChanges, ChatChange } from "@enzo/shared";
import { ChatProposal } from "@enzo/ui";
import { useCancelChanges, useConfirmChanges } from "../api/chatChanges.ts";
import { failureLine } from "./writeFailed.ts";

const OUTCOMES = { waiting: undefined, confirmed: "Confirmed", cancelled: "Cancelled" };

export type ProposedChangesProps = {
  /** The answer that proposed them. */
  answer: AnswerChanges;
  /** At least one. They are confirmed or cancelled together, so all have the same state. */
  changes: readonly ChatChange[];
};

/** What an answer proposed, which John confirms or cancels here, or what became of it. */
export function ProposedChanges({ answer, changes }: ProposedChangesProps) {
  const confirm = useConfirmChanges();
  const cancel = useCancelChanges();
  const outcome = OUTCOMES[changes[0]?.state ?? "waiting"];

  /** Why the last press came to nothing, until the next one or until the changes are decided. */
  const failure = () => {
    if (outcome) {
      // Such as on the other device, or by a press whose answer was lost. The outcome says it all.
      return undefined;
    }
    if (confirm.error) {
      return failureLine(
        confirm.error,
        "confirmed Enzo's proposal",
        "Enzo's proposal couldn't be confirmed",
      );
    }
    return cancel.error
      ? failureLine(
          cancel.error,
          "cancelled Enzo's proposal",
          "Enzo's proposal couldn't be cancelled",
        )
      : undefined;
  };

  return (
    <ChatProposal
      changes={changes.map(({ id, summary }) => ({ id, text: summary }))}
      outcome={outcome}
      busy={confirm.isPending || cancel.isPending}
      error={failure()}
      onConfirm={() => {
        cancel.reset();
        confirm.mutate(answer);
      }}
      onCancel={() => {
        confirm.reset();
        cancel.mutate(answer);
      }}
    />
  );
}
