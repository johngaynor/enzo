import { getRouteApi } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";

const root = getRouteApi("__root__");

/** How often a screen that is left open looks at the clock again, unless it asks for more. */
const LOOK_EVERY_MS = 60_000;

/**
 * The time on the app's clock, for a screen that changes with it, such as at
 * noon. It is read again each minute, or as often as `lookEveryMs` says, and
 * when the page comes back into view, since a phone stops the timers of a page
 * that isn't.
 *
 * `look` reads it at once, for a write that goes by the time. The screen then
 * moves on with it.
 */
export function useNow(lookEveryMs = LOOK_EVERY_MS): { now: Date; look: () => Date } {
  const now = root.useRouteContext({ select: (context) => context.now });
  const [moment, setMoment] = useState(() => now());

  const look = useCallback(() => {
    const next = now();
    setMoment(next);
    return next;
  }, [now]);

  useEffect(() => {
    const timer = setInterval(look, lookEveryMs);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [look, lookEveryMs]);

  return { now: moment, look };
}
