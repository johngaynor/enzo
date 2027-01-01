import {
  type DailySnapshot,
  type Day,
  dayAfter,
  dayBefore,
  dayOf,
  type Period,
  type PeriodKind,
  periodAfter,
  periodBefore,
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
import { dayAndTime, firstTimelineDay, periodName, periodShown, weekdayDay } from "../days.ts";
import { useNewDay } from "../useNewDay.ts";
import { useNow } from "../useNow.ts";
import { MonthlyRecord } from "./MonthlyRecord.tsx";
import { WeeklyRecord } from "./WeeklyRecord.tsx";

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

/** A link to the same kind of snapshot, of the period that holds this day. */
const linkTo = (period: Day) => (
  <Link from="/snapshots" to="/snapshots" search={(prev) => ({ ...prev, period })} />
);

/** The day shown, between links to the day before and the day after. None goes past the current day. */
function DayStepper({ day, today }: { day: Day; today: Day }) {
  return (
    <Stepper
      value={weekdayDay(day, today)}
      before={{
        label: "Show the day before",
        link: day > firstTimelineDay ? linkTo(dayBefore(day)) : undefined,
      }}
      after={{
        label: "Show the day after",
        link: day < today ? linkTo(dayAfter(day)) : undefined,
      }}
    />
  );
}

const periodWords: Record<PeriodKind, string> = {
  weekly: "week",
  monthly: "month",
  quarterly: "quarter",
};

/** The period shown, between links to the one before and the one after. None goes past the current one. */
function PeriodStepper({ shown, today }: { shown: Period; today: Day }) {
  const { kind, firstDay, lastDay } = shown;
  return (
    <Stepper
      value={periodName(shown, today)}
      before={{
        label: `Show the ${periodWords[kind]} before`,
        link: firstDay > firstTimelineDay ? linkTo(periodBefore(shown).firstDay) : undefined,
      }}
      after={{
        label: `Show the ${periodWords[kind]} after`,
        link: lastDay < today ? linkTo(periodAfter(shown).firstDay) : undefined,
      }}
    />
  );
}

/**
 * While the screen is open, a period can freeze, or begin a moment before it does on
 * the server. This asks again each minute until the answer has caught up.
 */
function useCatchUp({
  snapshot,
  isCurrent,
  now,
  refetch,
}: {
  snapshot: { isFrozen: boolean; freezesAt: string } | null;
  /** Whether it is now in the period, which then has a snapshot. */
  isCurrent: boolean;
  now: Date;
  refetch: () => unknown;
}) {
  useEffect(() => {
    const isBehind = snapshot
      ? !snapshot.isFrozen && now.getTime() >= new Date(snapshot.freezesAt).getTime()
      : isCurrent;
    if (isBehind) {
      void refetch();
    }
  }, [snapshot, isCurrent, now, refetch]);
}

function NoSnapshot({ of }: { of: string }) {
  return (
    <Card>
      <EmptyState>{`No snapshot of ${of}.`}</EmptyState>
    </Card>
  );
}

/** One day's snapshot, or a sentence when there is none. Only this asks the server for a day. */
function DailyView({ day, now }: { day: Day; now: Date }) {
  const today = dayOf(now);
  const { data: snapshot, refetch } = useSuspenseQuery(snapshotQueries.daily(day));
  useCatchUp({ snapshot, isCurrent: day === today, now, refetch });

  return snapshot ? (
    <DailyRecord snapshot={snapshot} today={today} />
  ) : (
    <NoSnapshot of={weekdayDay(day, today)} />
  );
}

/** The snapshot of a longer period, or a sentence when there is none. Only this asks the server for one. */
function PeriodView({ shown, now }: { shown: Period; now: Date }) {
  const today = dayOf(now);
  const name = periodName(shown, today);
  const { data: snapshot, refetch } = useSuspenseQuery(snapshotQueries.period(shown));
  const isCurrent = shown.firstDay <= today && today <= shown.lastDay;
  useCatchUp({ snapshot, isCurrent, now, refetch });
  // At midnight tasks are carried over, and what was due becomes overdue.
  useNewDay(now, () => {
    if (snapshot && !snapshot.isFrozen) {
      void refetch();
    }
  });

  if (!snapshot) {
    return <NoSnapshot of={name} />;
  }
  switch (snapshot.kind) {
    case "weekly":
      return <WeeklyRecord snapshot={snapshot} name={name} today={today} />;
    case "monthly":
      return <MonthlyRecord snapshot={snapshot} name={name} today={today} />;
    case "quarterly":
      // No tab shows a quarter yet.
      return null;
  }
}

/**
 * The snapshots, to read, of the kind in the address. That is the one of the
 * period that holds the day in the address, or of the current one so far.
 */
export function SnapshotsScreen() {
  const { now } = useNow();
  const today = dayOf(now);
  const { kind, period } = route.useSearch();
  const navigate = useNavigate({ from: "/snapshots" });

  let stepper = null;
  let view = (
    <Card>
      <EmptyState>{`No ${kind} snapshots yet.`}</EmptyState>
    </Card>
  );
  if (kind === "daily") {
    const day = period ?? today;
    stepper = <DayStepper day={day} today={today} />;
    view = <DailyView day={day} now={now} />;
  } else if (kind === "weekly" || kind === "monthly") {
    const shown = periodShown(kind, period, today);
    stepper = <PeriodStepper shown={shown} today={today} />;
    view = <PeriodView shown={shown} now={now} />;
  }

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
        {stepper}
      </Toolbar>
      {view}
    </>
  );
}
