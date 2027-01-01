import { getRouteApi } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";

const root = getRouteApi("__root__");

/** How often a screen that is left open looks at the clock again. */
const LOOK_EVERY_MS = 60_000;

/**
 * The time on the app's clock, for a screen that changes with it, such as at
 * noon. It is read again each minute, and when the page comes back into view,
 * since a phone stops the timers of a page that isn't.
 *
 * `look` reads it at once, for a write that goes by the time. The screen then
 * moves on with it.
 */
export function useNow(): { now: Date; look: () => Date } {
  const now = root.useRouteContext({ select: (context) => context.now });
  const [moment, setMoment] = useState(() => now());

  const look = useCallback(() => {
    const next = now();
    setMoment(next);
    return next;
  }, [now]);

  useEffect(() => {
    const timer = setInterval(look, LOOK_EVERY_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [look]);

  return { now: moment, look };
}
