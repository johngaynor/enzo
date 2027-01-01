import { type ReactNode, useLayoutEffect, useRef } from "react";
import { cn } from "../../lib/cn.ts";

export type ChatLayoutProps = {
  /** What the conversation is called, such as "Conversation". Only a screen reader hears it. */
  label: string;
  /** How many questions were asked. A new one brings the end of the page into view. */
  turns: number;
  /** The `ChatBox`, which stays in view at the bottom. */
  box: ReactNode;
  /** The questions and answers, oldest first, or an `EmptyState`. */
  children: ReactNode;
};

/** How far above the end of the page still counts as being there, in pixels. */
const nearEndDistance = 48;

/**
 * Keeps the end of the page in view while an answer is written, unless John has
 * scrolled up to read. It is the window that scrolls, since a screen has no
 * scrolling part of its own.
 */
function useFollowEnd(turns: number) {
  // Where John was before the content grew, which is too late to ask afterwards.
  const nearEnd = useRef(false);
  const shownTurns = useRef<number>(undefined);

  useLayoutEffect(() => {
    const look = () => {
      const end = document.documentElement.scrollHeight - window.innerHeight;
      nearEnd.current = end - window.scrollY <= nearEndDistance;
    };
    look();
    window.addEventListener("scroll", look, { passive: true });
    return () => window.removeEventListener("scroll", look);
  }, []);

  // After every render, since any of them can make the content grow.
  useLayoutEffect(() => {
    const before = shownTurns.current;
    shownTurns.current = turns;
    if (before === undefined) {
      return;
    }
    if (turns > before || nearEnd.current) {
      window.scrollTo({ top: document.documentElement.scrollHeight });
      // The browser tells of the scroll only later, and the answer may have grown by then.
      nearEnd.current = true;
    }
  });
}

/** A conversation, with the box for the next question below it, always in view. */
export function ChatLayout({ label, turns, box, children }: ChatLayoutProps) {
  useFollowEnd(turns);

  return (
    <section
      data-slot="chat-layout"
      aria-label={label}
      className="flex w-full max-w-180 flex-1 flex-col gap-4 md:gap-5"
    >
      <div className="flex flex-1 flex-col gap-5">{children}</div>
      <div
        data-slot="chat-layout-box"
        className={cn(
          "sticky bottom-(--tabbar-height) bg-background md:bottom-0",
          // It reaches over the page layout's padding below it, so that no text shows there as it
          // scrolls. On the phone it stands closer to the tab bar than that padding.
          "-mb-6 pb-3 md:-mb-8 md:pb-8",
          // And a little above it, so that no text touches the box.
          "-mt-3 pt-3",
        )}
      >
        {box}
      </div>
    </section>
  );
}
