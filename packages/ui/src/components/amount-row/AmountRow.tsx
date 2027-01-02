import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type AmountRowProps = Omit<ComponentProps<"li">, "children"> & {
  /** What the amount is of, such as the week "4 to 10 Jan". */
  name: string;
  /** The amount as it reads, such as "41h 10m of 40h". Pass "–" when it is empty. */
  amount: string;
  /** A `ProgressBar` with a `target`, across the full width under both. */
  bar?: ReactNode;
  /** Small `DayBars` of what the amount is made of, under the bar or, without one, the line. */
  dayBars?: ReactNode;
};

/** One amount with its name, to read, in a `List`. Its height follows `data-density`. */
export function AmountRow({ name, amount, bar, dayBars, className, ...props }: AmountRowProps) {
  return (
    <li
      data-slot="amount-row"
      className={cn(
        // The space above and below is more than another row's, since the bar's mark reaches past it.
        "flex min-h-(--row-h) flex-col justify-center gap-1.5 px-3 py-2.5 md:px-4",
        // A section of a record has side padding of its own.
        "[[data-slot=frozen-record]_&]:px-0",
        className,
      )}
      {...props}
    >
      <div
        data-slot="amount-row-line"
        className="flex flex-wrap items-baseline justify-between gap-x-3"
      >
        <span className="text-ui font-medium wrap-anywhere text-foreground">{name}</span>
        <span className="ml-auto text-ui whitespace-nowrap text-foreground">{amount}</span>
      </div>
      {bar}
      {dayBars ? (
        // The row's gap alone would leave the tallest day against the mark of the bar.
        <div data-slot="amount-row-day-bars" className="pt-1.5">
          {dayBars}
        </div>
      ) : null}
    </li>
  );
}
