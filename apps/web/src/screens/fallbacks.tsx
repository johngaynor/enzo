import { Button, Card, EmptyState, Loader, PageHeader } from "@enzo/ui";
import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

// The router shows these inside the page layout when a route has none of its
// own.

/** Shown while a loader takes longer than a moment. */
export function PendingScreen() {
  return (
    <Card>
      <EmptyState mark={<Loader label="Loading" />}>Loading…</EmptyState>
    </Card>
  );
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
      <PageHeader title="Something went wrong" />
      <Card>
        <EmptyState action={<Button onClick={() => router.invalidate()}>Try again</Button>}>
          {error instanceof Error ? error.message : String(error)}
        </EmptyState>
      </Card>
    </>
  );
}

/** Shown when no route matches, or a loader throws notFound(). */
export function NotFoundScreen() {
  return (
    <>
      <PageHeader title="Not found" />
      <Card>
        <EmptyState>Nothing lives at this address.</EmptyState>
      </Card>
    </>
  );
}
