import { type ReactNode, useLayoutEffect, useRef } from "react";
import { cn } from "../../lib/cn.ts";

export type ChatLayoutProps = {
  /** What the conversation is called, such as "Conversation". Only a screen reader hears it. */
  label: string;
  /** Which conversation shows. When it changes, the page doesn't go to the end of the new one. */
  conversation?: string;
  /** How many questions were asked. A new one brings the end of the page into view. */
  turns: number;
  /** The `ChatBox`, which stays in view at the bottom. Left out when nothing more can be asked. */
  box?: ReactNode;
  /** What stands to the right of the conversation from 1024px wide, under its title. */
  side?: { title: string; children: ReactNode };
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
function useFollowEnd(conversation: string | undefined, turns: number) {
  // Where John was before the content grew, which is too late to ask afterwards.
  const nearEnd = useRef(false);
  const shown = useRef<{ conversation: string | undefined; turns: number }>(undefined);

  useLayoutEffect(() => {
    const look = () => {
      nearEnd.current = isNearEnd();
    };
    look();
    window.addEventListener("scroll", look, { passive: true });
    return () => window.removeEventListener("scroll", look);
  }, []);

  // After every render, since any of them can make the content grow.
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = { conversation, turns };
    if (before === undefined) {
      return;
    }
    if (before.conversation !== conversation) {
      // Where John was in the other conversation says nothing about this one.
      nearEnd.current = isNearEnd();
      return;
    }
    if (turns > before.turns || nearEnd.current) {
      window.scrollTo({ top: document.documentElement.scrollHeight });
      // The browser tells of the scroll only later, and the answer may have grown by then.
      nearEnd.current = true;
    }
  });
}

function isNearEnd(): boolean {
  const end = document.documentElement.scrollHeight - window.innerHeight;
  return end - window.scrollY <= nearEndDistance;
}

/**
 * A conversation, with the box for the next question below it, always in view,
 * and what belongs beside it at the right of a wide window.
 */
export function ChatLayout({ label, conversation, turns, box, side, children }: ChatLayoutProps) {
  useFollowEnd(conversation, turns);

  const main = (
    <section
      data-slot="chat-layout"
      aria-label={label}
      className="flex w-full min-w-0 max-w-180 flex-1 flex-col gap-4 md:gap-5"
    >
      <div className="flex flex-1 flex-col gap-5">{children}</div>
      {box === undefined ? null : (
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
      )}
    </section>
  );

  if (!side) {
    return main;
  }
  return (
    <div data-slot="chat-layout-columns" className="flex flex-1 gap-8">
      {main}
      <aside
        data-slot="chat-layout-side"
        aria-label={side.title}
        className={cn(
          "hidden w-60 shrink-0 flex-col gap-2 lg:flex xl:w-70",
          // The page follows the conversation, so this stays in view and scrolls by itself. It is
          // as tall as the window without the page layout's padding.
          "sticky top-8 max-h-[calc(100dvh-(--spacing(16)))] self-start",
        )}
      >
        <h2 className="shrink-0 px-3 text-xs font-medium text-muted-foreground md:px-4">
          {side.title}
        </h2>
        <div className="min-h-0 overflow-y-auto">{side.children}</div>
      </aside>
    </div>
  );
}
