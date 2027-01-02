import { Button } from "../button/Button.tsx";
import { ErrorMessage } from "../error-message/ErrorMessage.tsx";

export type ChatProposalProps = {
  /** What would change, in order, each as one short line with no full stop. */
  changes: readonly { id: number; text: string }[];
  /** What became of it, such as "Confirmed". It stands in place of Confirm and Cancel. */
  outcome?: string;
  /** Whether a press is being carried out. Every button is disabled until it is. */
  busy?: boolean;
  /** Why the last press came to nothing, as a sentence. */
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Given when what was confirmed can be undone. "Undo" then stands beside the `outcome`. */
  onUndo?: () => void;
};

/** What an answer in a chat would change, which waits for John to confirm or cancel it, or what became of it. */
export function ChatProposal({
  changes,
  outcome,
  busy = false,
  error,
  onConfirm,
  onCancel,
  onUndo,
}: ChatProposalProps) {
  return (
    <div
      data-slot="chat-proposal"
      className="flex w-full min-w-0 flex-col gap-2 text-sm wrap-anywhere pointer-coarse:text-base"
    >
      <ul aria-label="Proposed changes" className="divide-y border-y">
        {changes.map(({ id, text }) => (
          <li key={id} className="py-2">
            {text}
          </li>
        ))}
      </ul>
      {outcome ? (
        <div className="flex flex-wrap items-center gap-2">
          <p data-slot="chat-proposal-outcome" className="text-muted-foreground">
            {outcome}
          </p>
          {onUndo ? (
            <Button variant="ghost" disabled={busy} onClick={onUndo}>
              Undo
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={onConfirm}>
            Confirm
          </Button>
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      )}
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
    </div>
  );
}
