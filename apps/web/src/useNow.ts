import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useState } from "react";

const root = getRouteApi("__root__");

/** How often a screen that is left open looks at the clock again. */
const LOOK_EVERY_MS = 60_000;

/**
 * The time on the app's clock, for a screen that changes with it, such as at
 * noon. It is read again each minute, and when the page comes back into view,
 * since a phone stops the timers of a page that isn't.
 */
export function useNow(): Date {
  const now = root.useRouteContext({ select: (context) => context.now });
  const [moment, setMoment] = useState(() => now());

  useEffect(() => {
    const look = () => setMoment(now());
    const timer = setInterval(look, LOOK_EVERY_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [now]);

  return moment;
}
