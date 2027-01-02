import { useEffect, useRef, useState } from "react";
import { HttpError } from "../api/http.ts";
import { useClockIn, useClockOut } from "../api/workSessions.ts";
import { useWriteFailures } from "./useWriteFailures.ts";

/**
 * How long the button stays off once a press is saved. The opposite button takes its
 * place, so the second half of a double press would undo the first. A phone doesn't
 * count taps, so the click's own count can't tell.
 */
const REST_MS = 500;

export type ClockOptions = {
  /** The id of the session that runs, or `null`. */
  runningId: number | null;
  /** Whether that may be from before the last press, or isn't known at all. */
  isStale: boolean;
};

/**
 * The button that clocks in or out, for each screen that has one: its two presses, when
 * it is off, and why the last press failed, for as long as that is worth saying.
 */
export function useClock({ runningId, isStale }: ClockOptions) {
  const { failures, clearFailures, showFailure } = useWriteFailures();
  const clockIn = useClockIn();
  const clockOut = useClockOut();
  const saving = clockIn.isPending || clockOut.isPending;

  const [resting, setResting] = useState(false);
  useEffect(() => {
    if (!resting || saving) {
      return;
    }
    const timer = setTimeout(() => setResting(false), REST_MS);
    return () => clearTimeout(timer);
  }, [resting, saving]);

  /**
   * The last press of the clock, if it failed: the server's code, and what ran at the first
   * read after it. It is `null` once another write was sent since, whose line doesn't go by
   * the clock.
   */
  const lastPress = useRef<{ code?: string; runningId?: number | null } | null>(null);

  // The line of a failed press goes once the clock has changed since, or when it says what isn't so.
  useEffect(() => {
    const pressed = lastPress.current;
    // While the sessions are stale, they may be from before the press.
    if (pressed === null || failures.length === 0 || isStale) {
      return;
    }
    const { code } = pressed;
    if (pressed.runningId === undefined) {
      pressed.runningId = runningId;
    }
    const isUntrue =
      (code === "already_clocked_in" && runningId === null) ||
      (code === "not_clocked_in" && runningId !== null);
    if (isUntrue || pressed.runningId !== runningId) {
      clearFailures();
    }
  }, [failures, isStale, runningId, clearFailures]);

  const press = (write: Promise<unknown>, did: string) => {
    setResting(true);
    const pressed: { code?: string } = {};
    lastPress.current = pressed;
    write.catch((error: Error) => {
      // Not set on the ref, since another write may have been sent meanwhile.
      pressed.code = error instanceof HttpError ? error.code : undefined;
    });
    showFailure(
      write,
      `The server didn't answer when you ${did}. The clock shows whether it was saved.`,
    );
  };

  return {
    failures,
    clearFailures,
    /** Shows why another write than a press failed. The clock doesn't take that line away. */
    showFailure: (write: Promise<unknown>, unanswered: string) => {
      lastPress.current = null;
      showFailure(write, unanswered);
    },
    /** Whether the button is off, since a press is being saved or was just now. */
    clockOff: saving || resting,
    clockIn: () => press(clockIn.mutateAsync(), "clocked in"),
    clockOut: () => press(clockOut.mutateAsync(), "clocked out"),
  };
}
