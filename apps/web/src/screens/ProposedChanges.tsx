import type { AnswerChanges, ChatChange } from "@enzo/shared";
import { ChatProposal } from "@enzo/ui";
import { useCancelChanges, useConfirmChanges, useUndoChanges } from "../api/chatChanges.ts";
import { failureLine } from "./writeFailed.ts";

const OUTCOMES = {
  waiting: undefined,
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  undone: "Undone",
};

export type ProposedChangesProps = {
  /** The answer that proposed them. */
  answer: AnswerChanges;
  /** At least one. They are confirmed, cancelled or undone together, so all have the same state. */
  changes: readonly ChatChange[];
};

/** What an answer proposed, which John confirms or cancels here, or what became of it, with Undo. */
export function ProposedChanges({ answer, changes }: ProposedChangesProps) {
  const confirm = useConfirmChanges();
  const cancel = useCancelChanges();
  const undo = useUndoChanges();
  const state = changes[0]?.state ?? "waiting";
  const canUndo = changes.every((change) => change.canUndo);

  /**
   * Why the last press came to nothing, until the next one or until the changes are in another
   * state, such as by the other device, or by a press whose answer was lost. That says it all.
   */
  const failure = () => {
    if (state === "confirmed" && undo.error) {
      return failureLine(undo.error, "undid Enzo's changes", "Enzo's changes couldn't be undone");
    }
    if (state !== "waiting") {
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
      destructive={changes.some((change) => change.state === "waiting" && change.deletes === true)}
      outcome={OUTCOMES[state]}
      busy={confirm.isPending || cancel.isPending || undo.isPending}
      error={failure()}
      onConfirm={() => {
        cancel.reset();
        confirm.mutate(answer);
      }}
      onCancel={() => {
        confirm.reset();
        cancel.mutate(answer);
      }}
      onUndo={canUndo ? () => undo.mutate(answer) : undefined}
    />
  );
}
