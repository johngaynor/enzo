import { type Day, dayOf, type WorkSession, type WorkWeek } from "@enzo/shared";
import {
  AmountRow,
  Button,
  Card,
  CardBody,
  Columns,
  DayBars,
  EmptyState,
  ErrorMessage,
  Figure,
  List,
  ListRow,
  ListRowValue,
  Menu,
  PageHeader,
  Pencil,
  Play,
  Plus,
  ProgressBar,
  Square,
  StatusLabel,
  TimeClock,
  type TimeClockProps,
} from "@enzo/ui";
import { useQueries, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { HttpError } from "../api/http.ts";
import { useClockIn, useClockOut, workSessionQueries } from "../api/workSessions.ts";
import { dayRange, timeOf, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import {
  dayLengthText,
  lengthText,
  minutesBetween,
  minutesToday,
  pastWeeks,
  sessionTitle,
  startText,
  targetBarEnd,
  weekMinutes,
  workedText,
} from "../workTime.ts";
import { AddSession } from "./AddSession.tsx";
import { useSessionActions } from "./useSessionActions.tsx";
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

const sessionCount = (count: number) => `${count} ${count === 1 ? "session" : "sessions"}`;

/**
 * What the clock says of today's sessions, of which `running` is the one with no end.
 * `workedMinutes` is how much of them all is on today.
 */
function readClock(
  sessions: WorkSession[],
  running: WorkSession | undefined,
  workedMinutes: number,
  now: Date,
): Pick<TimeClockProps, "status" | "value" | "label"> {
  const workedToday = lengthText(workedMinutes);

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

type SessionRowProps = {
  session: WorkSession;
  now: Date;
  onEdit: () => void;
  onDelete: () => void;
};

/** One of today's sessions: when it ran and how long it was, all of it and not only today's part. */
function SessionRow({ session, now, onEdit, onDelete }: SessionRowProps) {
  const today = dayOf(now);
  const title = sessionTitle(session, today);
  const start = new Date(session.startedAt);
  const end = session.endedAt === null ? null : new Date(session.endedAt);
  return (
    <ListRow
      title={title}
      detail={
        dayOf(start) === today ? undefined : `${lengthText(minutesToday(session, now))} of it today`
      }
      after={
        <>
          {end ? null : <StatusLabel status="running" />}
          <ListRowValue>{lengthText(minutesBetween(start, end ?? now))}</ListRowValue>
          <Menu
            label={`Open the menu for the session ${title}`}
            items={[
              { label: "Edit session", icon: <Pencil />, onSelect: onEdit },
              { label: "Delete session", destructive: true, onSelect: onDelete },
            ]}
          />
        </>
      }
    />
  );
}

type HoursBarProps = { label: string; minutes: number; hoursTarget: number };

/** What was worked in a week, as a bar with a mark at its target. */
function HoursBar({ label, minutes, hoursTarget }: HoursBarProps) {
  return (
    <ProgressBar
      label={label}
      done={minutes}
      target={hoursTarget * 60}
      total={targetBarEnd(hoursTarget) * 60}
      valueText={workedText(minutes, hoursTarget)}
    />
  );
}

/**
 * The hours of the week that holds today, in all and on each day, beside its target if
 * it has one. Today's are the clock's own, so that the two always say the same.
 */
function WeekCard({ week, current }: { week: WorkWeek; current: { today: Day; minutes: number } }) {
  const { today } = current;
  const { firstDay, lastDay, hoursTarget } = week;
  const { days, total } = weekMinutes(week, current);
  const value = workedText(total, hoursTarget);

  return (
    <Card title="This week" caption={dayRange(firstDay, lastDay, today)}>
      <CardBody>
        <Figure
          value={value}
          label={hoursTarget === null ? "worked this week" : "worked against the weekly target"}
        />
        {hoursTarget === null ? null : (
          <HoursBar label="Hours worked this week" minutes={total} hoursTarget={hoursTarget} />
        )}
        <DayBars
          size="small"
          label="Hours worked"
          days={days.map(({ day, minutes }) => ({
            day,
            amount: minutes,
            text: dayLengthText(minutes),
          }))}
          today={today}
        />
      </CardBody>
    </Card>
  );
}

/** The hours of weeks that are over, each beside the target that it had, if any. */
function PastWeeksCard({ weeks, today }: { weeks: WorkWeek[]; today: Day }) {
  return (
    <Card
      title="Past weeks"
      caption={
        <Link to="/snapshots" search={{ kind: "weekly" }}>
          All snapshots
        </Link>
      }
    >
      <List>
        {weeks.map((week) => {
          const { firstDay, lastDay, hoursTarget } = week;
          const days = dayRange(firstDay, lastDay, today);
          const { total } = weekMinutes(week);
          return (
            <AmountRow
              key={firstDay}
              name={days}
              amount={workedText(total, hoursTarget)}
              bar={
                hoursTarget === null ? null : (
                  <HoursBar
                    label={`Hours worked, ${days}`}
                    minutes={total}
                    hoursTarget={hoursTarget}
                  />
                )
              }
            />
          );
        })}
      </List>
    </Card>
  );
}

/**
 * The timeclock, with the button that clocks in or out, and the sessions that today's
 * total is made of. The hours of this week and of the three before it stand at the side,
 * and below them on the phone.
 */
export function WorkScreen() {
  const { now } = useNow(LOOK_EVERY_MS);
  const today = dayOf(now);
  const { data: sessions, isStale } = useSuspenseQuery({
    ...workSessionQueries.day(today),
    refetchInterval: ASK_EVERY_MS,
  });
  const week = useQuery({ ...workSessionQueries.week(today), refetchInterval: ASK_EVERY_MS });
  const workedToday = sessions.reduce((sum, session) => sum + minutesToday(session, now), 0);
  const pastReads = useQueries({
    queries: pastWeeks(today).map(({ firstDay }) => ({
      ...workSessionQueries.week(firstDay),
      refetchInterval: ASK_EVERY_MS,
    })),
  });
  // After a failed read a query still holds its old answer, so both cards go by its status.
  const past = pastReads.flatMap((read) => (read.isSuccess ? [read.data] : []));
  const weekCard = week.isSuccess && (
    <WeekCard week={week.data} current={{ today, minutes: workedToday }} />
  );
  const pastWeeksCard = past.length === pastReads.length && (
    <PastWeeksCard weeks={past} today={today} />
  );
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

  /**
   * The last press of the clock, if it failed: the server's code, and what ran at the first
   * read after it. It is `null` once a delete was sent since, whose line doesn't go by the clock.
   */
  const lastPress = useRef<{ code?: string; runningId?: number | null } | null>(null);
  const { edit, askToDelete, deleting, dialogs } = useSessionActions({
    today,
    clearFailures,
    showFailure: (write, unanswered) => {
      lastPress.current = null;
      showFailure(write, unanswered);
    },
  });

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

  // A clock out must not end a session that is being deleted.
  const clockOff = saving || resting || deleting;

  const press = (write: Promise<unknown>, did: string) => {
    setResting(true);
    const pressed: { code?: string } = {};
    lastPress.current = pressed;
    write.catch((error: Error) => {
      // Not set on the ref, since a delete may have been sent meanwhile.
      pressed.code = error instanceof HttpError ? error.code : undefined;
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
      {dialogs}
      <Columns
        keepSide
        side={
          (weekCard || pastWeeksCard) && (
            <>
              {weekCard}
              {pastWeeksCard}
            </>
          )
        }
      >
        <Card>
          <TimeClock
            {...readClock(sessions, running, workedToday, now)}
            action={
              running ? (
                <Button
                  variant="primary"
                  disabled={clockOff}
                  onClick={() => press(clockOut.mutateAsync(), "clocked out")}
                >
                  <Square />
                  Clock out
                </Button>
              ) : (
                <Button
                  variant="primary"
                  disabled={clockOff}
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
                <SessionRow
                  key={session.id}
                  session={session}
                  now={now}
                  onEdit={() => edit(session)}
                  onDelete={() => askToDelete(session)}
                />
              ))}
            </List>
          )}
        </Card>
      </Columns>
    </>
  );
}
