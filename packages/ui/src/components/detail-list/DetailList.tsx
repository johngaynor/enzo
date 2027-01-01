import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { titleLink } from "../../lib/titleLink.ts";

export type Detail = {
  /** What the value is, such as "Target date". No two in one list are the same. */
  label: string;
  /** Text, or a link element with no class of its own. */
  value: ReactNode;
};

export type DetailListProps = Omit<ComponentProps<"dl">, "children"> & {
  /** The details, in the order they are shown. */
  details: Detail[];
};

/** Labelled facts about one thing, each a muted label with its value at the right. */
export function DetailList({ details, className, ...props }: DetailListProps) {
  return (
    <dl data-slot="detail-list" className={cn("divide-y", className)} {...props}>
      {details.map(({ label, value }) => (
        <div key={label} className="flex justify-between gap-3 py-1.5">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className={cn("min-w-0 text-right font-medium wrap-anywhere", titleLink)}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
