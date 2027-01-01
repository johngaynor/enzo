import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type LabelledTextProps = Omit<ComponentProps<"div">, "children"> & {
  /** What the text is, such as "Why". */
  label: string;
  /** The text, a sentence or a few. */
  children: ReactNode;
};

/** A paragraph to read, under a small label. */
export function LabelledText({ label, children, className, ...props }: LabelledTextProps) {
  return (
    <div
      data-slot="labelled-text"
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
      {...props}
    >
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="wrap-anywhere">{children}</p>
    </div>
  );
}
