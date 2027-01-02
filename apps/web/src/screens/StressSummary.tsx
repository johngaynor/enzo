import type { StressWeek } from "@enzo/shared";
import { CardNote, DetailList, Figure } from "@enzo/ui";

export const checkInCount = (count: number) => `${count} ${count === 1 ? "check-in" : "check-ins"}`;

export type StressSummaryProps = Pick<StressWeek, "count" | "lowest" | "highest" | "contributors">;

/** What one or more check-ins came to: how many, their levels, and what they named. */
export function StressSummary({ count, lowest, highest, contributors }: StressSummaryProps) {
  return (
    <>
      <Figure
        value={checkInCount(count)}
        label={lowest === highest ? `level ${lowest}` : `levels from ${lowest} to ${highest}`}
      />
      {contributors.length === 0 ? null : (
        <>
          <CardNote>How many check-ins named each contributor</CardNote>
          <DetailList
            details={contributors.map(({ name, adding, relieving }) => ({
              label: name,
              value: `Adding ${adding} · Relieving ${relieving}`,
            }))}
          />
        </>
      )}
    </>
  );
}
