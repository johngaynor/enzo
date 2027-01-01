import type { ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { Slip } from "../slip/Slip.tsx";

type TableRow = {
  /** Tells the rows of one table apart. It isn't shown. */
  id: string | number;
  /** One for each column: text, a `StatusLabel` or a `TextWithSlip`. The first names the row. */
  cells: ReactNode[];
};

export type TableProps = {
  /** What the table shows, such as "Goals and how they stand". Only a screen reader hears it. */
  label: string;
  /** The heading of each column, such as "Progress". No two are the same. */
  columns: string[];
  /** The rows, in the order they are shown. */
  rows: TableRow[];
  /** What stands in place of the table when there are no rows, such as "– No goals". */
  empty: string;
};

export type TextWithSlipProps = {
  /** What moved, with both dates, such as "Target date 14 Mar to 28 Mar". */
  text: string;
  /** How far it moved, signed, such as "+14 days". */
  slip: string;
};

/** What a cell of a `Table` holds when a date moved: what moved, then how far. */
export function TextWithSlip({ text, slip }: TextWithSlipProps) {
  return (
    <>
      {text} <Slip>{slip}</Slip>
    </>
  );
}

/** The first column holds names, so it wraps, but never to less than this. */
const firstColumn = "min-w-42";

/**
 * Rows of facts to read, under a heading for each column. It is as wide as what it
 * sits in, and scrolls sideways inside itself when that is too narrow.
 */
export function Table({ label, columns, rows, empty }: TableProps) {
  if (rows.length === 0) {
    return (
      <p data-slot="table-empty" className="text-muted-foreground">
        {empty}
      </p>
    );
  }

  return (
    <div data-slot="table" className="w-full min-w-0">
      <section
        data-slot="table-region"
        aria-label={label}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls, so the keyboard has to reach it.
        tabIndex={0}
        className={cn(
          "overflow-x-auto outline-none",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        )}
      >
        <table className="w-full text-left">
          <thead>
            <tr className="border-b">
              {columns.map((column, index) => (
                <th
                  key={column}
                  scope="col"
                  className={cn(
                    "py-1.5 pr-4 text-xs font-medium whitespace-nowrap text-muted-foreground",
                    index === 0 && firstColumn,
                  )}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map(({ id, cells: [name, ...others] }) => (
              <tr key={id} className="align-top">
                <th scope="row" className={cn("py-2 pr-4 font-normal wrap-anywhere", firstColumn)}>
                  {name}
                </th>
                {others.map((cell, index) => (
                  <td key={columns[index + 1]} className="py-2 pr-4 align-top whitespace-nowrap">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
