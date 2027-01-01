import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";

export type CountListCount = {
  /** What is counted, such as "Tasks planned". Each label in a list is different. */
  label: string;
  /** How many there are. 0 shows as an en dash. */
  count: number;
};

export type CountListProps = Omit<ComponentProps<"div">, "children"> & {
  /** The counts, in the order they are shown. */
  counts: CountListCount[];
  /** A small line under the counts, such as "Freezes Thu 14 Jan, 12:00." */
  caption?: string;
};

/** A few counts to read, each row a muted label with its count at the right. */
export function CountList({ counts, caption, className, ...props }: CountListProps) {
  return (
    <div data-slot="count-list" className={cn("flex min-w-0 flex-col gap-3", className)} {...props}>
      <ul className="divide-y">
        {counts.map(({ label, count }) => (
          <li key={label} className="flex justify-between gap-3 py-1.5">
            <span className="min-w-0 wrap-anywhere text-muted-foreground">{label}</span>
            <span className="font-medium whitespace-nowrap">{count === 0 ? "–" : count}</span>
          </li>
        ))}
      </ul>
      {caption ? <p className="text-xs text-muted-foreground">{caption}</p> : null}
    </div>
  );
}
