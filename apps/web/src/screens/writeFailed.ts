import { UnreachableError } from "../api/http.ts";

/** Where John can see whether a write with no answer was saved: what the screen shows or links to. */
type Place = "list" | "daily snapshot";

/** What couldn't be done, and why: what John `did`, such as "reopened Run 6 miles", and how it `failed`. */
export function failureLine(
  error: Error,
  did: string,
  failed: string,
  place: Place = "list",
): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  return error instanceof UnreachableError
    ? `The server didn't answer when you ${did}. The ${place} shows whether it was saved.`
    : `${failed}. ${error.message}`;
}

/** What couldn't be done to a task, and why. */
export function writeFailed(
  error: Error,
  title: string,
  done: "checked off" | "reopened" | "moved" | "changed" | "deleted",
  place?: Place,
): string {
  return failureLine(error, `${done} ${title}`, `${title} couldn't be ${done}`, place);
}
