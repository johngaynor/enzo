import { UnreachableError } from "../api/http.ts";

/** Why a write failed: the server's own sentence, or `unanswered` when no answer came. */
export function whyFailed(error: Error, unanswered: string): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  return error instanceof UnreachableError ? unanswered : error.message;
}

/**
 * What couldn't be done, and why: what John `did`, such as "reopened Run 6 miles", how
 * it `failed`, and the part of the screen that shows how it is now.
 */
export function failureLine(
  error: Error,
  did: string,
  failed: string,
  shownBy: "list" | "box" = "list",
): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  return error instanceof UnreachableError
    ? `The server didn't answer when you ${did}. The ${shownBy} shows whether it was saved.`
    : `${failed}. ${error.message}`;
}

/** What couldn't be done to a task, and why. */
export function writeFailed(
  error: Error,
  title: string,
  done: "checked off" | "reopened" | "moved" | "changed" | "deleted",
): string {
  return failureLine(error, `${done} ${title}`, `${title} couldn't be ${done}`);
}
