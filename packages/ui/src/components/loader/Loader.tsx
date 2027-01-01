import { cva } from "class-variance-authority";
import { cn } from "../../lib/cn.ts";
import { DialTick, tickAngles } from "../dial-ticks/DialTicks.tsx";

const loaderVariants = cva("shrink-0", {
  variants: { size: { small: "size-4", default: "size-6", large: "size-12" } },
});

export type LoaderProps = {
  /** What is loading, such as "Loading today". Only a screen reader hears it. */
  label: string;
  /** `small` is for beside a line of text, and `large` for an empty screen. The default is for in a card. */
  size?: "small" | "default" | "large";
  className?: string;
};

/**
 * A wait of unknown length: a run of lit ticks that travels round the dial.
 * `styles.css` colours and moves the ticks, and finds them by the `data-slot`
 * and by their order, so the `<svg>` holds nothing else.
 */
export function Loader({ label, size = "default", className }: LoaderProps) {
  return (
    <svg
      data-slot="loader"
      viewBox="0 0 48 48"
      role="progressbar"
      aria-label={label}
      className={cn(loaderVariants({ size }), className)}
    >
      {tickAngles.map((angle) => (
        <DialTick key={angle} angle={angle} length="quiet" />
      ))}
    </svg>
  );
}
