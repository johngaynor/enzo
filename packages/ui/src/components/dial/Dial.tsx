import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";
import { DialTick, tickAngles } from "../dial-ticks/DialTicks.tsx";

export type DialProps = {
  /** Plays one rev, and then the dial is at rest. To play it again, render a new dial. */
  startup?: boolean;
  /** Its size, such as `size-5`. Left out, it is 24px. */
  className?: string;
  /** For where the word "Enzo" stands beside it, so that the name isn't read twice. */
  "aria-hidden"?: ComponentProps<"svg">["aria-hidden"];
  /** Called once each part of the dial has ended its startup. They all end together. */
  onAnimationEnd?: ComponentProps<"svg">["onAnimationEnd"];
};

/**
 * Enzo's logo: eleven rev ticks around a core. `styles.css` colours and moves
 * the parts, and finds them by the `data-slot` and by their order, so the ticks
 * come first.
 */
export function Dial({ startup = false, className, ...props }: DialProps) {
  return (
    <svg
      data-slot="dial"
      data-startup={startup ? "" : undefined}
      viewBox="0 0 48 48"
      role="img"
      aria-label="Enzo"
      aria-hidden={props["aria-hidden"]}
      onAnimationEnd={props.onAnimationEnd}
      className={cn("size-6 shrink-0", className)}
    >
      {tickAngles.map((angle) => (
        <DialTick key={angle} angle={angle} length="quiet" />
      ))}
      {startup && <polygon points="20.8,24 27.2,24 24,12.5" />}
      <circle cx="24" cy="24" r="4.2" />
    </svg>
  );
}
