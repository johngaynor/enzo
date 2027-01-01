import {
  type DailySnapshot,
  type Day,
  dayAfter,
  dayBefore,
  dayOf,
  type Snapshot,
} from "@enzo/shared";
import {
  Card,
  EmptyState,
  FactColumns,
  FactList,
  Figure,
  FigureRow,
  FrozenRecord,
  PageHeader,
  Stepper,
  Tabs,
  type TabsOption,
  Toolbar,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { snapshotQueries } from "../api/snapshots.ts";
import { dayAndTime, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";

const route = getRouteApi("/snapshots");

const kinds: TabsOption<Snapshot["kind"]>[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
];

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

/** The day shown, between links to the day before and the day after. None goes past the current day. */
function DayStepper({ day, today }: { day: Day; today: Day }) {
  const linkTo = (period: Day) => (
    <Link from="/snapshots" to="/snapshots" search={(prev) => ({ ...prev, period })} />
  );

  return (
    <Stepper
      value={weekdayDay(day, today)}
      before={{ label: "Show the day before", link: linkTo(dayBefore(day)) }}
      after={{
        label: "Show the day after",
        link: day < today ? linkTo(dayAfter(day)) : undefined,
      }}
    />
  );
}

/** One day's snapshot, or a sentence when there is none. Only this asks the server for a day. */
function DailyView({ day, now }: { day: Day; now: Date }) {
  const today = dayOf(now);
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

  return snapshot ? (
    <DailyRecord snapshot={snapshot} today={today} />
  ) : (
    <Card>
      <EmptyState>{`No snapshot of ${weekdayDay(day, today)}.`}</EmptyState>
    </Card>
  );
}

/**
 * The snapshots, to read, of the kind in the address. For a daily one, that is
 * the day in the address, or the current day so far.
 */
export function SnapshotsScreen() {
  const { now } = useNow();
  const today = dayOf(now);
  const { kind, period } = route.useSearch();
  const navigate = useNavigate({ from: "/snapshots" });
  const day = period ?? today;

  return (
    <>
      <PageHeader title="Snapshots" eyebrow="Saved by Enzo when each period ends" />
      <Toolbar>
        <Tabs
          label="Period"
          options={kinds}
          value={kind}
          onValueChange={(picked) =>
            void navigate({ to: "/snapshots", search: (prev) => ({ ...prev, kind: picked }) })
          }
        />
        {kind === "daily" ? <DayStepper day={day} today={today} /> : null}
      </Toolbar>
      {kind === "daily" ? (
        <DailyView day={day} now={now} />
      ) : (
        <Card>
          <EmptyState>{`No ${kind} snapshots yet.`}</EmptyState>
        </Card>
      )}
    </>
  );
}
