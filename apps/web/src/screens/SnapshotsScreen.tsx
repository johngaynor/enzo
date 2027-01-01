import { type DailySnapshot, type Day, dayOf } from "@enzo/shared";
import {
  Card,
  EmptyState,
  FactColumns,
  FactList,
  Figure,
  FigureRow,
  FrozenRecord,
  PageHeader,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useEffect } from "react";
import { snapshotQueries } from "../api/snapshots.ts";
import { dayAndTime, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";

const route = getRouteApi("/snapshots");

type SnapshotTask = DailySnapshot["content"]["tasks"][number];

const countOrDash = (count: number) => (count === 0 ? "–" : count);

/** Where a task went that was carried over or moved. */
function wentTo({ state, toDay }: SnapshotTask, today: Day): string {
  if (toDay === null) {
    return "Moved to unplanned";
  }
  return `${state === "carried_over" ? "Carried over" : "Moved"} to ${weekdayDay(toDay, today)}`;
}

/** How one day stood, or stands so far. There is nothing in it to press. */
function DailyRecord({ snapshot, today }: { snapshot: DailySnapshot; today: Day }) {
  const { counts, tasks, deliverablesFinished } = snapshot.content;
  const freezing = dayAndTime(new Date(snapshot.freezesAt), today);
  const done = tasks.filter(({ state }) => state === "done");
  const gone = tasks.filter(({ state }) => state === "carried_over" || state === "moved_by_hand");

  return (
    <FrozenRecord
      frozenAt={snapshot.isFrozen ? freezing : undefined}
      freezesAt={snapshot.isFrozen ? undefined : freezing}
      heading={
        <Figure
          size="large"
          eyebrow={`Daily snapshot · ${weekdayDay(snapshot.periodStart, today)}`}
          value={counts.planned === 0 ? "–" : `${counts.done} of ${counts.planned}`}
          label="tasks done"
        />
      }
    >
      <FigureRow>
        <Figure value={countOrDash(counts.planned)} label="Tasks planned" />
        <Figure value={countOrDash(counts.done)} label="Tasks done" />
        <Figure value={countOrDash(counts.carriedOver)} label="Carried over" />
        <Figure value={countOrDash(counts.movedByHand)} label="Moved by hand" />
        <Figure value={countOrDash(counts.deliverablesFinished)} label="Deliverables finished" />
      </FigureRow>
      <FactColumns>
        <FactList
          title="Done"
          facts={done.map(({ id, title, deliverable }) => ({
            id,
            name: title,
            detail: deliverable?.title,
          }))}
          empty="– No tasks done"
        />
        <FactList
          title="Carried over or moved"
          facts={gone.map((task) => ({
            id: task.id,
            name: task.title,
            detail: wentTo(task, today),
          }))}
          empty="– No tasks carried over or moved"
        />
        <FactList
          title="Deliverables finished"
          facts={deliverablesFinished.map(({ id, title, goal }) => ({
            id,
            name: title,
            detail: goal.title,
          }))}
          empty="– No deliverables finished"
        />
      </FactColumns>
    </FrozenRecord>
  );
}

/** One day's snapshot, to read: the day in the address, or the current day so far. */
export function SnapshotsScreen() {
  const { now } = useNow();
  const today = dayOf(now);
  const { period } = route.useSearch();
  const day = period ?? today;
  const { data: snapshot, refetch } = useSuspenseQuery(snapshotQueries.daily(day));

  // While the screen is open, a day can freeze, or begin a moment before it does
  // on the server. Ask again each minute until the answer has caught up.
  useEffect(() => {
    const isBehind = snapshot
      ? !snapshot.isFrozen && now.getTime() >= new Date(snapshot.freezesAt).getTime()
      : day === dayOf(now);
    if (isBehind) {
      void refetch();
    }
  }, [snapshot, day, now, refetch]);

  return (
    <>
      <PageHeader title="Snapshots" eyebrow="Saved by Enzo when each period ends" />
      {snapshot ? (
        <DailyRecord snapshot={snapshot} today={today} />
      ) : (
        <Card>
          <EmptyState>{`No snapshot of ${weekdayDay(day, today)}.`}</EmptyState>
        </Card>
      )}
    </>
  );
}
