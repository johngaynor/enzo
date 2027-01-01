import { Button } from "@enzo/ui";
import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { HttpError } from "../api/http.ts";

// The router shows these when a route has none of its own. They are
// placeholders with no look yet, like the rest of the screens.

/** Shown while a loader takes longer than a moment. */
export function PendingScreen() {
  return (
    <main>
      <p>Loading…</p>
    </main>
  );
}

/** Shown when a loader or a screen fails. */
export function ErrorScreen({ error }: ErrorComponentProps) {
  const router = useRouter();
  const queryErrors = useQueryErrorResetBoundary();

  // Let the failed queries run again on the next try.
  useEffect(() => {
    queryErrors.reset();
  }, [queryErrors]);

  // No status means the request never got an answer.
  const unreachable = !(error instanceof HttpError);

  return (
    <main>
      <h1>{unreachable ? "Can't reach Enzo's server" : "Something went wrong"}</h1>
      <p>{unreachable ? "Check that the Mac Studio is on and connected." : error.message}</p>
      <Button onClick={() => router.invalidate()}>Try again</Button>
    </main>
  );
}

/** Shown when no route matches, or a loader throws notFound(). */
export function NotFoundScreen() {
  return (
    <main>
      <h1>Not found</h1>
      <p>Nothing lives at this address.</p>
    </main>
  );
}
