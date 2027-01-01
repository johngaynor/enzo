import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";

export type DateChangeRowProps = Omit<ComponentProps<"li">, "children"> & {
  /** What moved, as a sentence, such as "Target date moved from 14 Mar to 28 Mar." */
  text: string;
  /** How far it moved, signed, such as "+14 days". */
  slip: string;
  /** When it was changed, such as "Changed 6 Dec 2026, 19:42". */
  time: string;
};

/** One change of a date, to read, in a `List`. Its height follows `data-density`. */
export function DateChangeRow({ text, slip, time, className, ...props }: DateChangeRowProps) {
  return (
    <li
      data-slot="date-change-row"
      className={cn(
        "flex min-h-(--row-h) flex-col justify-center px-3 py-1 md:px-4 md:py-1.5",
        className,
      )}
      {...props}
    >
      <p className="text-ui wrap-anywhere">
        {text} <span className="font-medium whitespace-nowrap text-foreground">{slip}</span>
      </p>
      <p className="font-mono text-xs text-muted-foreground">{time}</p>
    </li>
  );
}
