import { Button } from "@enzo/ui";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect } from "react";
import { healthQueries } from "../api/health.ts";

const root = getRouteApi("__root__");

/** How often to look for the server by itself while it can't be reached. */
export const LOOK_AGAIN_MS = 5000;

/** Shown in place of every screen while the server gives no answer. */
export function UnreachableScreen() {
  const router = useRouter();
  const { queryClient, connection } = root.useRouteContext();

  const lookAgain = useCallback(async () => {
    try {
      // Ask the server directly, past the cache. A failure leaves this screen up.
      await queryClient.query({ ...healthQueries.status(), staleTime: 0, retry: false });
    } catch {
      return;
    }
    // It's back. Everything held may be old, so mark it stale and load the screen again.
    await queryClient.invalidateQueries();
    await router.invalidate();
    connection.set(true);
  }, [queryClient, connection, router]);

  useEffect(() => {
    const timer = setInterval(lookAgain, LOOK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [lookAgain]);

  return (
    <main>
      <h1>Can't reach Enzo's server</h1>
      <p>Check that the Mac Studio is on and connected.</p>
      <Button onClick={lookAgain}>Try again</Button>
    </main>
  );
}
