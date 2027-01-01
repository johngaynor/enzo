import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";

export type Fact = {
  /** Tells the facts of one list apart. It isn't shown. */
  id: string | number;
  /** The thing's name, such as "Run 5 miles". */
  name: string;
  /** What to say of it, such as "Moved to Thu 14 Jan". */
  detail?: string;
  /** How far a date in the detail moved, signed, such as "+7 days". */
  slip?: string;
};

export type FactListProps = Omit<ComponentProps<"div">, "title" | "children"> & {
  /** What the facts have in common, such as "Done". */
  title: string;
  /** The facts, in the order they are shown. */
  facts: Fact[];
  /** What stands in place of the list when there are no facts, such as "– No tasks done". */
  empty: string;
};

/** A short list to read, each row a name with a muted detail at the right. */
export function FactList({ title, facts, empty, className, ...props }: FactListProps) {
  return (
    <div data-slot="fact-list" className={cn("flex min-w-0 flex-col gap-2", className)} {...props}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {facts.length > 0 ? (
        <ul className="divide-y">
          {facts.map(({ id, name, detail, slip }) => (
            <li key={id} className="flex justify-between gap-3 py-1.5">
              <span className="min-w-0 wrap-anywhere">{name}</span>
              {detail || slip ? (
                <span className="min-w-0 text-right wrap-anywhere text-muted-foreground">
                  {detail}
                  {detail && slip ? " " : null}
                  {slip ? (
                    <span className="font-medium whitespace-nowrap text-foreground">{slip}</span>
                  ) : null}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{empty}</p>
      )}
    </div>
  );
}

export type FactColumnsProps = ComponentProps<"div">;

/** Sets fact lists side by side where each has at least 280px, and in one column otherwise. */
export function FactColumns({ className, ...props }: FactColumnsProps) {
  return (
    <div
      data-slot="fact-columns"
      className={cn(
        "grid grid-cols-[repeat(auto-fit,minmax(min(--spacing(70),100%),1fr))] items-start gap-6",
        className,
      )}
      {...props}
    />
  );
}
