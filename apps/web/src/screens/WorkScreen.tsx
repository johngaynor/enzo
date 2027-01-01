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
} from "@enzo/ui";
import { useQueries, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { workSessionQueries } from "../api/workSessions.ts";
import { dayRange, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import {
  dayLengthText,
  lengthText,
  minutesBetween,
  minutesToday,
  pastWeeks,
  readClock,
  sessionCount,
  sessionTitle,
  targetBarEnd,
  weekMinutes,
  workedMinutes,
  workedText,
} from "../workTime.ts";
import { AddSession } from "./AddSession.tsx";
import { useClock } from "./useClock.ts";
import { useSessionActions } from "./useSessionActions.tsx";

/** How often the screen asks for the sessions again, for a press on another device. */
const ASK_EVERY_MS = 5_000;

/** How often it looks at the clock, so that two devices turn to a new minute together. */
const LOOK_EVERY_MS = 1_000;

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
  const workedToday = workedMinutes(sessions, now);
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
  // `opening` counts the times the dialog was opened, so that each starts afresh.
  const [adding, setAdding] = useState({ open: false, opening: 0 });
  const running = sessions.find(({ endedAt }) => endedAt === null);
  const { failures, clearFailures, showFailure, clockOff, clockIn, clockOut } = useClock({
    runningId: running?.id ?? null,
    isStale,
  });
  const { edit, askToDelete, deleting, dialogs } = useSessionActions({
    today,
    clearFailures,
    showFailure,
  });
  // A clock out must not end a session that is being deleted.
  const buttonOff = clockOff || deleting;

  const clock = readClock(sessions, now);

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
            status={
              clock.since === null ? (
                clock.status
              ) : (
                <StatusLabel status="clocked-in" detail={clock.since} />
              )
            }
            value={clock.value ?? "–"}
            label={clock.label}
            action={
              running ? (
                <Button variant="primary" disabled={buttonOff} onClick={clockOut}>
                  <Square />
                  Clock out
                </Button>
              ) : (
                <Button variant="primary" disabled={buttonOff} onClick={clockIn}>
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
