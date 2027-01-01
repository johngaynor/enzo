import { type Day, periodAfter, periodOf, type QuarterlySnapshot } from "@enzo/shared";
import {
  FactList,
  Figure,
  FigureRow,
  FrozenRecord,
  FrozenRecordTitle,
  StatusLabel,
  Table,
  TextWithSlip,
} from "@enzo/ui";
import { dayAndTime, fullMonthRange, quarterOf, shortDay, slipBetween } from "../days.ts";
import { countOrDash, progressOrDash } from "./counts.ts";

type Goal = QuarterlySnapshot["content"]["goals"][number];

/** The section with a row for each goal. */
function Goals({ goals, today }: { goals: Goal[]; today: Day }) {
  return (
    <>
      <FrozenRecordTitle>Goals</FrozenRecordTitle>
      <Table
        label="Goals and what became of them"
        columns={["Goal", "At the start", "At the end", "Outcome", "Changes"]}
        rows={goals.map((goal) => {
          const { id, title, status, endedOn, targetDateChanged: changed } = goal;
          return {
            id,
            cells: [
              title,
              progressOrDash(goal.progressAtStart),
              progressOrDash(goal.progressAtEnd),
              <StatusLabel
                key="outcome"
                status={status}
                detail={endedOn ? shortDay(endedOn, today) : undefined}
              />,
              changed ? (
                <TextWithSlip
                  key="changes"
                  text={`Target date ${shortDay(changed.from, today)} to ${shortDay(changed.to, today)}`}
                  slip={slipBetween(changed.from, changed.to)}
                />
              ) : (
                "–"
              ),
            ],
          };
        })}
        empty="– No goals"
      />
    </>
  );
}

export type QuarterlyRecordProps = {
  snapshot: QuarterlySnapshot;
  today: Day;
};

/** How one quarter stood, or stands so far. There is nothing in it to press. */
export function QuarterlyRecord({ snapshot, today }: QuarterlyRecordProps) {
  const { counts, goals } = snapshot.content;
  const freezing = dayAndTime(new Date(snapshot.freezesAt), today);
  const quarter = periodOf("quarterly", snapshot.periodStart);
  const nextQuarter = quarterOf(periodAfter(quarter).firstDay).toLowerCase();

  return (
    <FrozenRecord
      frozenAt={snapshot.isFrozen ? freezing : undefined}
      freezesAt={snapshot.isFrozen ? undefined : freezing}
      heading={
        <Figure
          size="large"
          eyebrow={`Quarterly snapshot · ${fullMonthRange(quarter.firstDay, quarter.lastDay)}`}
          value={goals.length === 0 ? "–" : `${counts.achieved} of ${goals.length}`}
          label="goals achieved"
        />
      }
    >
      <FigureRow>
        <Figure value={countOrDash(counts.achieved)} label="Achieved" />
        <Figure value={countOrDash(counts.missed)} label="Missed" />
        <Figure value={countOrDash(counts.dropped)} label="Dropped" />
        <Figure value={countOrDash(counts.changed)} label="Target date changed" />
        <Figure value={countOrDash(counts.active)} label="Still active" />
      </FigureRow>
      <Goals goals={goals} today={today} />
      <FactList
        title={`Active going into ${nextQuarter}`}
        facts={goals
          .filter(({ status }) => status === "active")
          .map(({ id, title, targetDate }) => ({
            id,
            name: title,
            detail: `by ${shortDay(targetDate, today)}`,
          }))}
        empty="– No goals still active"
      />
    </FrozenRecord>
  );
}
