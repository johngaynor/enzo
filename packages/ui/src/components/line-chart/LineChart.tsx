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
) &
  (
    | {
        /** What was aimed for, in the unit of the amounts. */
        target: number;
        /** How the target reads, such as "$84,000.00". Only a screen reader hears it. */
        targetText: string;
      }
    | { target?: never; targetText?: never }
  );

export type LineChartScaleLine = {
  /** Where the line stands, in the unit of the amounts. */
  value: number;
  /** How the value reads, such as "80k". */
  label: string;
};

export type LineChartProps = {
  /** What the amounts are of, such as "Net worth". A screen reader hears it, and the key shows it. */
  label: string;
  /**
   * The periods in order, at least one. One with no amount leaves a gap in the
   * line, and one with no target leaves a gap in the target line.
   */
  periods: LineChartPeriod[];
  /** The lines of the scale, three or four, no two with the same value. */
  scale: LineChartScaleLine[];
  /**
   * What the key calls the last amount, such as "Latest finalised month". Only a
   * chart with a target has a key.
   */
  latestLabel?: string | undefined;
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

/** The `points` of a polyline through a run. */
const pathOf = (run: Point[]) => run.map(({ x, y }) => `${x},${y}`).join(" ");

/** What both layers of lines share. They stretch to the plot, one over the other. */
const layer = {
  viewBox: "0 0 100 100",
  preserveAspectRatio: "none",
  className: "absolute inset-0 size-full overflow-visible",
} as const;

const dot = "absolute -translate-x-1/2 -translate-y-1/2 rounded-full";
const smallText = "text-xs whitespace-nowrap text-muted-foreground";

/**
 * One amount for each of a row of periods, as an ink line over a scale. The
 * line breaks where a period has no amount, and a red dot marks the last amount.
 * Targets are a dashed line under it, and bring a key that names the marks.
 *
 * The lines are SVGs that stretch to the width. The text and the dots are HTML,
 * so that they keep their size and shape at every width. The ink has an SVG of
 * its own, so that it lies over the dots of the targets too.
 */
export function LineChart({
  label,
  periods,
  scale,
  latestLabel = "Latest",
  className,
}: LineChartProps) {
  const amounts = periods.flatMap(({ amount }) => (amount === undefined ? [] : [amount]));
  const targets = periods.flatMap(({ target }) => (target === undefined ? [] : [target]));
  const values = [...scale.map(({ value }) => value), ...amounts, ...targets];
  const highest = Math.max(...values);
  const lowest = Math.min(...values);

  const yOf = (value: number) => ((highest - value) * 100) / (highest - lowest);
  // A single period has no row to be spread over, so it stands in the middle.
  const xOf = (index: number) => (periods.length === 1 ? 50 : (index * 100) / (periods.length - 1));

  const pointOf = (value: number | undefined, index: number) =>
    value === undefined ? undefined : { x: xOf(index), y: yOf(value) };
  const runs = runsOf(periods.map(({ amount }, index) => pointOf(amount, index)));
  const targetRuns = runsOf(periods.map(({ target }, index) => pointOf(target, index)));
  const last = runs.at(-1)?.at(-1);

  const heard = periods.map(({ label: name, text = "none", targetText }) =>
    targetText === undefined ? `${name} ${text}` : `${name} ${text}, target ${targetText}`,
  );
  const key = [
    { mark: "h-0.5 w-5 bg-mark", word: label },
    { mark: "w-5 border-t-2 border-dashed border-tick", word: "Target" },
    { mark: "size-2 rounded-full bg-needle", word: latestLabel },
  ];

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
        <svg aria-hidden="true" {...layer}>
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
          {targetRuns
            .filter((run) => run.length > 1)
            .map((run) => (
              <polyline
                key={run[0]?.x}
                data-slot="line-chart-target-line"
                points={pathOf(run)}
                strokeWidth={1.5}
                strokeDasharray="4 4"
                vectorEffect="non-scaling-stroke"
                className="fill-none stroke-tick"
              />
            ))}
        </svg>
        {targetRuns.map(([point, next]) =>
          point && !next ? (
            <span
              key={point.x}
              data-slot="line-chart-target-dot"
              className={cn(dot, "size-1 bg-tick")}
              style={placeOf(point)}
            />
          ) : null,
        )}
        <svg aria-hidden="true" {...layer}>
          {runs
            .filter((run) => run.length > 1)
            .map((run) => (
              <polyline
                key={run[0]?.x}
                data-slot="line-chart-line"
                points={pathOf(run)}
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

      {targets.length > 0 && (
        <div
          data-slot="line-chart-key"
          className="col-span-2 mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground"
        >
          {key.map(({ mark, word }) => (
            <span key={mark} data-slot="line-chart-key-item" className="flex items-center gap-1.5">
              <span aria-hidden="true" className={mark} />
              {word}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
