import { cn } from "../../lib/cn.ts";

export type LineChartPeriod = {
  /** The period's name, such as "Jan". */
  label: string;
} & (
  | {
      /** How much there was of it, in any unit. */
      amount: number;
      /** How the amount reads, such as "$84,200.00". Only a screen reader hears it. */
      text: string;
    }
  | { amount?: never; text?: never }
);

export type LineChartScaleLine = {
  /** Where the line stands, in the unit of the amounts. */
  value: number;
  /** How the value reads, such as "80k". */
  label: string;
};

export type LineChartProps = {
  /** What the amounts are of, such as "Net worth". Only a screen reader hears it. */
  label: string;
  /** The periods in order, at least one. One with no amount leaves a gap in the line. */
  periods: LineChartPeriod[];
  /** The lines of the scale, three or four, no two with the same value. */
  scale: LineChartScaleLine[];
  className?: string;
};

/** A point of the plot, in percent from its left and from its top. */
type Point = { x: number; y: number };

/** The points in runs with no gap between them. `undefined` is a gap. */
function runsOf(points: (Point | undefined)[]): Point[][] {
  const runs: Point[][] = [[]];
  for (const point of points) {
    if (point) {
      runs.at(-1)?.push(point);
    } else {
      runs.push([]);
    }
  }
  return runs.filter((run) => run.length > 0);
}

const placeOf = ({ x, y }: Point) => ({ left: `${x}%`, top: `${y}%` });

const dot = "absolute -translate-x-1/2 -translate-y-1/2 rounded-full";
const smallText = "text-xs whitespace-nowrap text-muted-foreground";

/**
 * One amount for each of a row of periods, as an ink line over a scale. The
 * line breaks where a period has no amount, and a red dot marks the last amount.
 *
 * The lines are an SVG that stretches to the width. The text and the dots are
 * HTML over it, so that they keep their size and shape at every width.
 */
export function LineChart({ label, periods, scale, className }: LineChartProps) {
  const amounts = periods.flatMap(({ amount }) => (amount === undefined ? [] : [amount]));
  const values = [...scale.map(({ value }) => value), ...amounts];
  const highest = Math.max(...values);
  const lowest = Math.min(...values);

  const yOf = (value: number) => ((highest - value) * 100) / (highest - lowest);
  // A single period has no row to be spread over, so it stands in the middle.
  const xOf = (index: number) => (periods.length === 1 ? 50 : (index * 100) / (periods.length - 1));

  const runs = runsOf(
    periods.map(({ amount }, index) =>
      amount === undefined ? undefined : { x: xOf(index), y: yOf(amount) },
    ),
  );
  const last = runs.at(-1)?.at(-1);
  const heard = periods.map((period) => `${period.label} ${period.text ?? "none"}`);

  return (
    // A screen reader hears the label in place of everything inside.
    <div
      data-slot="line-chart"
      role="img"
      aria-label={`${label}: ${heard.join("; ")}`}
      className={cn("grid grid-cols-[auto_minmax(0,1fr)]", className)}
    >
      {/* The labels share one cell, which is then as wide as the widest of them. */}
      <div
        data-slot="line-chart-scale"
        className="col-start-1 row-start-1 mt-2 grid pr-2 text-right"
      >
        {scale.map((line) => (
          <span
            key={line.value}
            data-slot="line-chart-scale-label"
            className={cn(
              "relative col-start-1 row-start-1 -translate-y-1/2 self-start",
              smallText,
            )}
            style={{ top: `${yOf(line.value)}%` }}
          >
            {line.label}
          </span>
        ))}
      </div>

      {/* The room above is for half of the top label, and at the right for half of the last period's. */}
      <div
        data-slot="line-chart-plot"
        className="relative col-start-2 row-start-1 mt-2 mr-3 h-40 md:h-48"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          {scale.map(({ value }) => (
            <line
              key={value}
              data-slot="line-chart-scale-line"
              x1={0}
              x2={100}
              y1={yOf(value)}
              y2={yOf(value)}
              vectorEffect="non-scaling-stroke"
              className="stroke-border stroke-1"
            />
          ))}
          {runs
            .filter((run) => run.length > 1)
            .map((run) => (
              <polyline
                key={run[0]?.x}
                data-slot="line-chart-line"
                points={run.map(({ x, y }) => `${x},${y}`).join(" ")}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className="fill-none stroke-mark stroke-2"
              />
            ))}
        </svg>
        {runs.map(([point, next]) =>
          // The last amount has the red dot, also where it stands alone.
          point && !next && point !== last ? (
            <span
              key={point.x}
              data-slot="line-chart-dot"
              className={cn(dot, "size-1 bg-mark")}
              style={placeOf(point)}
            />
          ) : null,
        )}
        {last && (
          <span
            data-slot="line-chart-last"
            className={cn(dot, "size-2 bg-needle")}
            style={placeOf(last)}
          />
        )}
      </div>

      <div data-slot="line-chart-periods" className="relative col-start-2 mt-2 mr-3 h-4">
        {periods.map((period, index) => (
          <span
            key={xOf(index)}
            data-slot="line-chart-period"
            className={cn(
              "absolute top-0 -translate-x-1/2",
              smallText,
              // Every second one on a phone, counted back from the last.
              (periods.length - 1 - index) % 2 === 1 && "hidden md:block",
            )}
            style={{ left: `${xOf(index)}%` }}
          >
            {period.label}
          </span>
        ))}
      </div>
    </div>
  );
}
