import { type Day, dayOf, type WorkSession } from "@enzo/shared";
import {
  Button,
  Card,
  EmptyState,
  ErrorMessage,
  List,
  ListRow,
  ListRowValue,
  PageHeader,
  Play,
  Plus,
  Square,
  StatusLabel,
  TimeClock,
  type TimeClockProps,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { HttpError } from "../api/http.ts";
import { useClockIn, useClockOut, workSessionQueries } from "../api/workSessions.ts";
import { dayAndTime, timeOf, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { lengthText, minutesBetween, minutesToday } from "../workTime.ts";
import { AddSession } from "./AddSession.tsx";
import { useWriteFailures } from "./useWriteFailures.ts";

/** How often the screen asks for the sessions again, for a press on another device. */
const ASK_EVERY_MS = 5_000;

/** How often it looks at the clock, so that two devices turn to a new minute together. */
const LOOK_EVERY_MS = 1_000;

/**
 * How long the button stays off once a press is saved. The opposite button takes its
 * place, so the second half of a double press would undo the first. A phone doesn't
 * count taps, so the click's own count can't tell.
 */
const REST_MS = 500;

/** When a session began, such as "13:05", with its day when that isn't today. */
const startText = (start: Date, today: Day) =>
  dayOf(start) === today ? timeOf(start) : dayAndTime(start, today);

const sessionCount = (count: number) => `${count} ${count === 1 ? "session" : "sessions"}`;

/** What the clock says of today's sessions, of which `running` is the one with no end. */
function readClock(
  sessions: WorkSession[],
  running: WorkSession | undefined,
  now: Date,
): Pick<TimeClockProps, "status" | "value" | "label"> {
  const workedToday = lengthText(
    sessions.reduce((sum, session) => sum + minutesToday(session, now), 0),
  );

  if (running) {
    const start = new Date(running.startedAt);
    const since = `since ${startText(start, dayOf(now))}`;
    return {
      status: <StatusLabel status="clocked-in" detail={since} />,
      value: lengthText(minutesBetween(start, now)),
      label: `this session · ${workedToday} today`,
    };
  }
  if (sessions.length === 0) {
    return { status: "Not clocked in", value: "–", label: "no sessions today" };
  }
  const ends = sessions.map(({ endedAt }) => (endedAt === null ? 0 : Date.parse(endedAt)));
  return {
    status: `Clocked out at ${timeOf(new Date(Math.max(...ends)))}`,
    value: workedToday,
    label: `worked today, in ${sessionCount(sessions.length)}`,
  };
}

/** One of today's sessions: when it ran and how long it was, all of it and not only today's part. */
function SessionRow({ session, now }: { session: WorkSession; now: Date }) {
  const today = dayOf(now);
  const start = new Date(session.startedAt);
  const end = session.endedAt === null ? null : new Date(session.endedAt);
  return (
    <ListRow
      title={`${startText(start, today)} to ${end ? timeOf(end) : "now"}`}
      detail={
        dayOf(start) === today ? undefined : `${lengthText(minutesToday(session, now))} of it today`
      }
      after={
        <>
          {end ? null : <StatusLabel status="running" />}
          <ListRowValue>{lengthText(minutesBetween(start, end ?? now))}</ListRowValue>
        </>
      }
    />
  );
}

/** The timeclock, with the button that clocks in or out, and the sessions that today's total is made of. */
export function WorkScreen() {
  const { now } = useNow(LOOK_EVERY_MS);
  const today = dayOf(now);
  const { data: sessions, isStale } = useSuspenseQuery({
    ...workSessionQueries.day(today),
    refetchInterval: ASK_EVERY_MS,
  });
  const { failures, clearFailures, showFailure } = useWriteFailures();
  // `opening` counts the times the dialog was opened, so that each starts afresh.
  const [adding, setAdding] = useState({ open: false, opening: 0 });
  const clockIn = useClockIn();
  const clockOut = useClockOut();
  const saving = clockIn.isPending || clockOut.isPending;
  const running = sessions.find(({ endedAt }) => endedAt === null);
  const runningId = running?.id ?? null;

  const [resting, setResting] = useState(false);
  useEffect(() => {
    if (!resting || saving) {
      return;
    }
    const timer = setTimeout(() => setResting(false), REST_MS);
    return () => clearTimeout(timer);
  }, [resting, saving]);

  /** The last press that failed: the server's code, and what ran at the first read after it. */
  const failed = useRef<{ code?: string; runningId?: number | null }>({});
  // A failure's line goes once the clock has changed since, or when it says what isn't so.
  useEffect(() => {
    // While the sessions are stale, they may be from before the press.
    if (failures.length === 0 || isStale) {
      return;
    }
    const { code } = failed.current;
    if (failed.current.runningId === undefined) {
      failed.current.runningId = runningId;
    }
    const isUntrue =
      (code === "already_clocked_in" && runningId === null) ||
      (code === "not_clocked_in" && runningId !== null);
    if (isUntrue || failed.current.runningId !== runningId) {
      clearFailures();
    }
  }, [failures, isStale, runningId, clearFailures]);

  const press = (write: Promise<unknown>, did: string) => {
    setResting(true);
    failed.current = {};
    write.catch((error: Error) => {
      failed.current = { code: error instanceof HttpError ? error.code : undefined };
    });
    showFailure(
      write,
      `The server didn't answer when you ${did}. The clock shows whether it was saved.`,
    );
  };

  return (
    <>
      <PageHeader title="Work" eyebrow={weekdayDay(today, today)} />
      {failures.map((line) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
      <AddSession
        key={`add ${adding.opening}`}
        open={adding.open}
        today={today}
        onSend={clearFailures}
        onClose={() => setAdding(({ opening }) => ({ open: false, opening }))}
      />
      <Card>
        <TimeClock
          {...readClock(sessions, running, now)}
          action={
            running ? (
              <Button
                variant="primary"
                disabled={saving || resting}
                onClick={() => press(clockOut.mutateAsync(), "clocked out")}
              >
                <Square />
                Clock out
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={saving || resting}
                onClick={() => press(clockIn.mutateAsync(), "clocked in")}
              >
                <Play />
                Clock in
              </Button>
            )
          }
        />
      </Card>
      <Card
        title="Today's sessions"
        caption={sessions.length === 0 ? undefined : sessionCount(sessions.length)}
        footer={
          <Button
            variant="ghost"
            onClick={() => setAdding(({ opening }) => ({ open: true, opening: opening + 1 }))}
          >
            <Plus />
            Add session
          </Button>
        }
      >
        {sessions.length === 0 ? (
          <EmptyState>No sessions today.</EmptyState>
        ) : (
          <List>
            {sessions.map((session) => (
              <SessionRow key={session.id} session={session} now={now} />
            ))}
          </List>
        )}
      </Card>
    </>
  );
}
