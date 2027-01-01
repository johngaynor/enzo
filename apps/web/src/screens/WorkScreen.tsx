import { type Day, dayOf, type WorkSession, type WorkWeek } from "@enzo/shared";
import {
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
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { workSessionQueries } from "../api/workSessions.ts";
import { dayRange, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import {
  dayLengthText,
  lengthText,
  minutesBetween,
  minutesToday,
  readClock,
  sessionCount,
  sessionTitle,
  targetBarEnd,
  targetText,
  weekMinutes,
  workedMinutes,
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

/**
 * The hours of the week that holds today, in all and on each day, beside its target if
 * it has one. Today's are the clock's own, so that the two always say the same.
 */
function WeekCard({ week, current }: { week: WorkWeek; current: { today: Day; minutes: number } }) {
  const { today } = current;
  const { firstDay, lastDay, hoursTarget } = week;
  const { days, total } = weekMinutes(week, current);
  const worked = lengthText(total);
  let value = total === 0 ? "–" : worked;
  if (hoursTarget !== null) {
    value = `${worked} of ${targetText(hoursTarget)}`;
  }

  return (
    <Card title="This week" caption={dayRange(firstDay, lastDay, today)}>
      <CardBody>
        <Figure
          value={value}
          label={hoursTarget === null ? "worked this week" : "worked against the weekly target"}
        />
        {hoursTarget === null ? null : (
          <ProgressBar
            label="Hours worked this week"
            done={total}
            target={hoursTarget * 60}
            total={targetBarEnd(hoursTarget) * 60}
            valueText={value}
          />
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

/**
 * The timeclock, with the button that clocks in or out, and the sessions that today's
 * total is made of. This week's hours stand at the side, and below them on the phone.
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
          // After a failed read a query still holds its old answer, so go by its status.
          week.isSuccess && <WeekCard week={week.data} current={{ today, minutes: workedToday }} />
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
