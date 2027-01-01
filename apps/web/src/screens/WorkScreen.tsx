import { dayOf, type WorkSession } from "@enzo/shared";
import {
  Button,
  Card,
  ErrorMessage,
  PageHeader,
  Play,
  Square,
  StatusLabel,
  TimeClock,
  type TimeClockProps,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useClockIn, useClockOut, workSessionQueries } from "../api/workSessions.ts";
import { dayAndTime, timeOf, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { lengthText, minutesBetween, minutesToday } from "../workTime.ts";
import { useWriteFailures } from "./useWriteFailures.ts";

/** How often the screen asks for the sessions again, for a press on another device. */
const ASK_EVERY_MS = 5_000;

/** How often it looks at the clock, so that two devices turn to a new minute together. */
const LOOK_EVERY_MS = 1_000;

/** What the clock says of today's sessions, of which `running` is the one with no end. */
function readClock(
  sessions: WorkSession[],
  running: WorkSession | undefined,
  now: Date,
): Pick<TimeClockProps, "status" | "value" | "label"> {
  const today = dayOf(now);
  const workedToday = lengthText(
    sessions.reduce((sum, session) => sum + minutesToday(session, now), 0),
  );

  if (running) {
    const start = new Date(running.startedAt);
    const since = dayOf(start) === today ? timeOf(start) : dayAndTime(start, today);
    return {
      status: <StatusLabel status="clocked-in" detail={`since ${since}`} />,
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
    label: `worked today, in ${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`,
  };
}

/** The timeclock: whether John is clocked in, how long he has worked today, and the button for it. */
export function WorkScreen() {
  const { now } = useNow(LOOK_EVERY_MS);
  const today = dayOf(now);
  const { data: sessions } = useSuspenseQuery({
    ...workSessionQueries.day(today),
    refetchInterval: ASK_EVERY_MS,
  });
  const { failures, showFailure } = useWriteFailures();
  const clockIn = useClockIn();
  const clockOut = useClockOut();
  const saving = clockIn.isPending || clockOut.isPending;
  const running = sessions.find(({ endedAt }) => endedAt === null);

  const unanswered = (did: string) =>
    `The server didn't answer when you ${did}. The clock shows whether it was saved.`;

  return (
    <>
      <PageHeader title="Work" eyebrow={weekdayDay(today, today)} />
      {failures.map((line) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
      <Card>
        <TimeClock
          {...readClock(sessions, running, now)}
          action={
            running ? (
              <Button
                variant="primary"
                disabled={saving}
                onClick={() => showFailure(clockOut.mutateAsync(), unanswered("clocked out"))}
              >
                <Square />
                Clock out
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={saving}
                onClick={() => showFailure(clockIn.mutateAsync(), unanswered("clocked in"))}
              >
                <Play />
                Clock in
              </Button>
            )
          }
        />
      </Card>
    </>
  );
}
