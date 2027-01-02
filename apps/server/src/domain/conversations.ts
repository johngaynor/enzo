import {
  type ChatChange,
  type ChatMessage,
  type ConversationMessage,
  MAX_TURNS,
  type SavedMessage,
} from "@enzo/shared";
import { ConflictError } from "./errors.ts";

const UNFINISHED = "(This answer was not finished.)";

/** What the model reads of a change that an earlier answer proposed. */
const WHAT_JOHN_DID: Record<ChatChange["state"], string> = {
  waiting: "It waits for John's answer.",
  confirmed: "John confirmed it.",
  cancelled: "John cancelled it.",
  undone: "John confirmed it, and then undid it.",
};

/** The turn of the next question, given all that was said by turn. A full conversation refuses it. */
export function nextTurn(messages: readonly Pick<SavedMessage, "turn">[]): number {
  const last = messages.at(-1)?.turn ?? 0;
  if (last >= MAX_TURNS) {
    throw new ConflictError(
      `This conversation has reached its limit of ${MAX_TURNS} questions. Start a new one to go on.`,
      "conversation_full",
    );
  }
  return last + 1;
}

/**
 * What the model is given of a saved conversation: every turn, each with a
 * question and an answer. An answer that stopped or failed says so, and so does
 * one that is missing, since Enzo is still on it or the server went down. After an
 * answer comes a line for each change that it proposed, which says what John did with
 * it.
 */
export function earlierTurns(messages: readonly ConversationMessage[]): ChatMessage[] {
  const answers = new Map(
    messages.filter(({ from }) => from === "enzo").map((answer) => [answer.turn, answer]),
  );
  return messages
    .filter(({ from }) => from === "john")
    .flatMap(({ turn, text }): ChatMessage[] => [
      { from: "john", text },
      { from: "enzo", text: answerText(answers.get(turn)) },
    ]);
}

function answerText(answer: ConversationMessage | undefined): string {
  if (answer?.state === "finished") {
    const { text, changes = [] } = answer;
    const lines = changes.map(
      // A summary of two sentences, such as a delete's, ends with a full stop already.
      ({ summary, state }) =>
        `[Proposed: ${summary}${summary.endsWith(".") ? "" : "."} ${WHAT_JOHN_DID[state]}]`,
    );
    return lines.length > 0 ? `${text}\n\n${lines.join("\n")}` : text;
  }
  return answer?.text ? `${answer.text}\n\n${UNFINISHED}` : UNFINISHED;
}
