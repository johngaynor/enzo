import { Card, EmptyState, PageHeader } from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { healthQueries } from "../api/health.ts";

/** A placeholder that proves the router, the query cache and the server are wired up. */
export function TodayScreen() {
  const { data: health } = useSuspenseQuery(healthQueries.status());

  return (
    <>
      <PageHeader title="Today" eyebrow={`Today is ${health.today}.`} />
      <Card>
        <EmptyState>Nothing to show here yet.</EmptyState>
      </Card>
    </>
  );
}
