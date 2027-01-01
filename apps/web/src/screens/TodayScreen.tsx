import { Button } from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { healthQueries } from "../api/health.ts";

/** A placeholder that proves the router, the query cache and the server are wired up. */
export function TodayScreen() {
  const { data: health } = useSuspenseQuery(healthQueries.status());

  return (
    <main>
      <h1>Enzo</h1>
      <p>Today is {health.today}.</p>
      <Button>Add task</Button>
    </main>
  );
}
