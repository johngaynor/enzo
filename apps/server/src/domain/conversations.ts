import type { ChatMessage, SavedMessage } from "@enzo/shared";
import { ConflictError } from "./errors.ts";

/** How many questions one conversation holds, whatever became of their answers. */
export const MAX_TURNS = 40;

const UNFINISHED = "(This answer was not finished.)";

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
 * one that is missing, since Enzo is still on it or the server went down.
 */
export function earlierTurns(messages: readonly SavedMessage[]): ChatMessage[] {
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

function answerText(answer: SavedMessage | undefined): string {
  if (answer?.state === "finished") {
    return answer.text;
  }
  return answer?.text ? `${answer.text}\n\n${UNFINISHED}` : UNFINISHED;
}
