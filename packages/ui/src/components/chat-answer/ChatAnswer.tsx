import type { ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export type ChatAnswerProps = {
  /**
   * Paragraphs and short lists, as plain `<p>`s and `<ul>`s with no class. Both may hold a
   * `<strong>`, and a `<p>` with only a `<strong>` is a label above a list.
   */
  children: ReactNode;
  /** What the answer was made from, such as "From: your goals". */
  source?: string;
};

/** Enzo's answer in a chat, as plain text on the page. */
export function ChatAnswer({ children, source }: ChatAnswerProps) {
  return (
    <div
      data-slot="chat-answer"
      className={cn(
        "flex w-full min-w-0 flex-col gap-2 text-sm wrap-anywhere pointer-coarse:text-base",
        // The caller's list has no class of its own. An item is text, or a name and its detail.
        "[&_ul]:divide-y [&_ul]:border-y",
        "[&_li]:flex [&_li]:flex-wrap [&_li]:justify-between [&_li]:gap-x-4 [&_li]:gap-y-0.5 [&_li]:py-2",
        "[&_li>span:first-child]:font-medium [&_li>span+span]:text-muted-foreground",
        // An item with bold text in it is one run of text, which flex would push apart.
        "[&_strong]:font-medium [&_li:has(>strong)]:block",
      )}
    >
      {children}
      {source ? (
        <p data-slot="chat-answer-source" className="text-xs text-muted-foreground">
          {source}
        </p>
      ) : null}
    </div>
  );
}
