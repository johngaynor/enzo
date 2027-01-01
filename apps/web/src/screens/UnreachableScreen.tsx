import { Button, FullPageMessage, WifiOff } from "@enzo/ui";
import type { QueryClient } from "@tanstack/react-query";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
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

/** A moment's local time on the 24-hour clock, such as 09:41. */
function timeOf(moment: Date): string {
  const hours = String(moment.getHours()).padStart(2, "0");
  const minutes = String(moment.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

/** Shown in place of every screen while the server gives no answer. */
export function UnreachableScreen() {
  const router = useRouter();
  const { queryClient, connection, now } = root.useRouteContext();
  const looking = useRef(false);
  const shown = useRef(true);
  // The request that brought this screen up was the first try.
  const [lastTried, setLastTried] = useState(() => now());

  const lookAgain = useCallback(async () => {
    if (looking.current) {
      return;
    }
    looking.current = true;
    const startedAt = now();
    try {
      try {
        // Ask the server directly, past the cache.
        await queryClient.query({ ...healthQueries.status(), staleTime: 0, retry: false });
      } catch (error) {
        if (error instanceof UnreachableError) {
          setLastTried(startedAt);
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
      if (anyUnanswered(queryClient)) {
        setLastTried(startedAt);
      } else if (shown.current) {
        connection.set(true);
      }
    } finally {
      looking.current = false;
    }
  }, [queryClient, connection, router, now]);

  useEffect(() => {
    shown.current = true;
    const timer = setInterval(lookAgain, LOOK_AGAIN_MS);
    return () => {
      shown.current = false;
      clearInterval(timer);
    };
  }, [lookAgain]);

  return (
    <FullPageMessage
      icon={<WifiOff />}
      title="Can't reach the Mac Studio"
      action={
        <Button variant="primary" onClick={lookAgain}>
          Try again
        </Button>
      }
      caption={`Last tried ${timeOf(lastTried)}`}
    >
      Enzo's data lives there, so nothing is shown until it connects. Away from home, check that the
      private network is on.
    </FullPageMessage>
  );
}
