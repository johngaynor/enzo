import { UnreachableError } from "../api/http.ts";

/** Why a write failed: the server's own sentence, or `unanswered` when no answer came. */
export function whyFailed(error: Error, unanswered: string): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  return error instanceof UnreachableError ? unanswered : error.message;
}

/**
 * Why what was added to a list by its name wasn't added, or may not have been, as one
 * sentence or two. It gives the name, since the field may hold another one by then.
 */
export function addingFailed(error: Error, name: string): string {
  return whyFailed(
    error,
    `The server didn't answer, so "${name}" may already be saved. Check the list before you add it again.`,
  );
}

/** What shows whether a write with no answer was saved: a part of the screen, or what it links to. */
type ShownBy = "list" | "box" | "field" | "row" | "daily snapshot";

/**
 * What couldn't be done, and why: what John `did`, such as "reopened Run 6 miles", how
 * it `failed`, and what shows how it is now.
 */
export function failureLine(
  error: Error,
  did: string,
  failed: string,
  shownBy: ShownBy = "list",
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
  shownBy?: ShownBy,
): string {
  return failureLine(error, `${done} ${title}`, `${title} couldn't be ${done}`, shownBy);
}
