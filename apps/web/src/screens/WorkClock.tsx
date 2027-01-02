import { dayOf } from "@enzo/shared";
import {
  Button,
  Card,
  CardBody,
  ErrorMessage,
  List,
  ListRow,
  Play,
  RunningMark,
  Square,
} from "@enzo/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { workSessionQueries } from "../api/workSessions.ts";
import { useNow } from "../useNow.ts";
import { readClock } from "../workTime.ts";
import { useClock } from "./useClock.ts";

/** How often it asks for the sessions again and looks at the clock, both as the Work screen does. */
const ASK_EVERY_MS = 5_000;
const LOOK_EVERY_MS = 1_000;

/**
 * Whether the work clock runs and the time on it, in one row that opens Work and has the
 * button that clocks in or out. Why the last press failed stands above it. When the
 * sessions can't be read, only that line is left, or nothing when there is none. It has
 * its own look at the clock, so that the screen around it doesn't render each second.
 */
export function WorkClock() {
  const { now } = useNow(LOOK_EVERY_MS);
  const sessions = useQuery({
    ...workSessionQueries.day(dayOf(now)),
    refetchInterval: ASK_EVERY_MS,
  });
  // After a failed read a query still holds its old answer, so go by its status.
  const read = sessions.isSuccess ? sessions.data : undefined;
  const running = read?.find(({ endedAt }) => endedAt === null);
  const { failures, clockOff, clockIn, clockOut } = useClock({
    runningId: running?.id ?? null,
    isStale: read === undefined || sessions.isStale,
  });
  const clock = read && readClock(read, now);
  if (!clock && failures.length === 0) {
    return null;
  }

  return (
    <Card aria-label="Work clock">
      {failures.length > 0 ? (
        <CardBody>
          {failures.map((line) => (
            <ErrorMessage key={line}>{line}</ErrorMessage>
          ))}
        </CardBody>
      ) : null}
      {clock ? (
        <List>
          <ListRow
            title={<Link to="/work">{clock.status}</Link>}
            detail={clock.value === null ? "No sessions today" : `${clock.value} ${clock.label}`}
            before={clock.since === null ? undefined : <RunningMark />}
            after={
              running ? (
                <Button variant="secondary" disabled={clockOff} onClick={clockOut}>
                  <Square />
                  Clock out
                </Button>
              ) : (
                <Button variant="secondary" disabled={clockOff} onClick={clockIn}>
                  <Play />
                  Clock in
                </Button>
              )
            }
          />
        </List>
      ) : null}
    </Card>
  );
}
