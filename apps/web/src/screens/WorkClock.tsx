import { dayOf } from "@enzo/shared";
import { Card, List, ListRow, RunningMark } from "@enzo/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { workSessionQueries } from "../api/workSessions.ts";
import { useNow } from "../useNow.ts";
import { readClock } from "../workTime.ts";

/** How often it asks for the sessions again and looks at the clock, both as the Work screen does. */
const ASK_EVERY_MS = 5_000;
const LOOK_EVERY_MS = 1_000;

/**
 * Whether the work clock runs and the time on it, in one row that opens Work, or
 * nothing when the sessions can't be read. It has its own look at the clock, so that
 * the screen around it doesn't render each second.
 */
export function WorkClock() {
  const { now } = useNow(LOOK_EVERY_MS);
  const sessions = useQuery({
    ...workSessionQueries.day(dayOf(now)),
    refetchInterval: ASK_EVERY_MS,
  });
  // After a failed read a query still holds its old answer, so go by its status.
  if (!sessions.isSuccess) {
    return null;
  }

  const { since, status, value, label } = readClock(sessions.data, now);
  return (
    <Card aria-label="Work clock">
      <List>
        <ListRow
          title={<Link to="/work">{status}</Link>}
          detail={value === null ? "No sessions today" : `${value} ${label}`}
          before={since === null ? undefined : <RunningMark />}
        />
      </List>
    </Card>
  );
}
