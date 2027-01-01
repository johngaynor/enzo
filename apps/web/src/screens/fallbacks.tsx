import { Button } from "@enzo/ui";
import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

// The router shows these inside the page layout when a route has none of its
// own. They are placeholders with no look yet.

/** Shown while a loader takes longer than a moment. */
export function PendingScreen() {
  return <p>Loading…</p>;
}

/** Shown when a loader or a screen fails. No answer at all is the root layout's to show, not this. */
export function ErrorScreen({ error }: ErrorComponentProps) {
  const router = useRouter();
  const queryErrors = useQueryErrorResetBoundary();

  // Let the failed queries run again on the next try.
  useEffect(() => {
    queryErrors.reset();
  }, [queryErrors]);

  return (
    <>
      <h1>Something went wrong</h1>
      <p>{error instanceof Error ? error.message : String(error)}</p>
      <Button onClick={() => router.invalidate()}>Try again</Button>
    </>
  );
}

/** Shown when no route matches, or a loader throws notFound(). */
export function NotFoundScreen() {
  return (
    <>
      <h1>Not found</h1>
      <p>Nothing lives at this address.</p>
    </>
  );
}
