import { Button } from "@enzo/ui";
import type { QueryClient } from "@tanstack/react-query";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import { healthQueries } from "../api/health.ts";
import { UnreachableError } from "../api/http.ts";

const root = getRouteApi("__root__");

/** How often to look for the server by itself while it can't be reached. */
export const LOOK_AGAIN_MS = 5000;

function anyUnanswered(queryClient: QueryClient): boolean {
  return queryClient
    .getQueryCache()
    .getAll()
    .some((query) => query.state.error instanceof UnreachableError);
}

/** Shown in place of every screen while the server gives no answer. */
export function UnreachableScreen() {
  const router = useRouter();
  const { queryClient, connection } = root.useRouteContext();
  const looking = useRef(false);
  const shown = useRef(true);

  const lookAgain = useCallback(async () => {
    if (looking.current) {
      return;
    }
    looking.current = true;
    try {
      try {
        // Ask the server directly, past the cache.
        await queryClient.query({ ...healthQueries.status(), staleTime: 0, retry: false });
      } catch (error) {
        if (error instanceof UnreachableError) {
          return;
        }
        // Any answer, even an error, means the server is there.
      }
      // It's back. Forget failures nothing is watching, ask again for everything
      // the hidden screen holds, and run the loaders of anything that failed.
      await queryClient.resetQueries({
        type: "inactive",
        predicate: (query) => query.state.error instanceof UnreachableError,
      });
      await queryClient.invalidateQueries();
      await router.invalidate();
      // Only show the screen if all of that got answers.
      if (shown.current && !anyUnanswered(queryClient)) {
        connection.set(true);
      }
    } finally {
      looking.current = false;
    }
  }, [queryClient, connection, router]);

  useEffect(() => {
    shown.current = true;
    const timer = setInterval(lookAgain, LOOK_AGAIN_MS);
    return () => {
      shown.current = false;
      clearInterval(timer);
    };
  }, [lookAgain]);

  return (
    <main>
      <h1>Can't reach Enzo's server</h1>
      <p>Check that the Mac Studio is on and connected.</p>
      <Button onClick={lookAgain}>Try again</Button>
    </main>
  );
}
