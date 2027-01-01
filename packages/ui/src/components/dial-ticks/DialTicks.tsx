/**
 * The angle of each of the dial's eleven ticks, in degrees clockwise from the
 * top. They span 270 degrees and leave the bottom open.
 */
export const tickAngles = Array.from({ length: 11 }, (_, index) => -135 + 27 * index);

/** Where a tick ends. Each starts at y 12, and a quiet one is 60 percent of a full one. */
const tickEnd = { quiet: 6.6, full: 3 };

export type DialTickProps = {
  /** One of `tickAngles`. */
  angle: number;
  length: "quiet" | "full";
};

/**
 * One tick of the dial, for an `<svg>` with a 48 by 48 `viewBox`. Only this
 * package's own components use it, and each gives the tick its colour.
 */
export function DialTick({ angle, length }: DialTickProps) {
  return (
    <line
      x1="24"
      y1="12"
      x2="24"
      y2={tickEnd[length]}
      transform={`rotate(${angle} 24 24)`}
      strokeWidth={2.8}
      strokeLinecap="round"
    />
  );
}
