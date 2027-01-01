import { dayOf } from "@enzo/shared";
import { useEffect, useRef } from "react";

/**
 * Calls `askAgain` when a day begins while the screen is open, for what the server
 * works out for the day it is asked on. It calls it once more at the next look at
 * the clock, since the server's own clock can be a moment behind.
 *
 * `now` comes from `useNow`, and is a new one at each look.
 */
export function useNewDay(now: Date, askAgain: () => void): void {
  const today = dayOf(now);
  const asking = useRef({ day: today, left: 0 });

  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each look at the clock. An answer that came changes `askAgain`, and would use up the second call at once.
  useEffect(() => {
    if (asking.current.day !== today) {
      asking.current = { day: today, left: 2 };
    }
    if (asking.current.left > 0) {
      asking.current.left -= 1;
      askAgain();
    }
  }, [now]);
}
