import { UnreachableError } from "../api/http.ts";

/** What couldn't be done to a task, and why. */
export function writeFailed(
  error: Error,
  title: string,
  done: "checked off" | "reopened" | "moved",
): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  return error instanceof UnreachableError
    ? `The server didn't answer when you ${done} ${title}. The list shows whether it was saved.`
    : `${title} couldn't be ${done}. ${error.message}`;
}
