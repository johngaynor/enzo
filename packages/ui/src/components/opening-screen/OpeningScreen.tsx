import { useEffect, useEffectEvent, useRef } from "react";
import { Dial } from "../dial/Dial.tsx";

export type OpeningScreenProps = {
  /**
   * Called once, when the dial's rev has ended: at once under reduced motion, where it
   * doesn't play, and after 5 seconds at the latest.
   */
  onRevEnd?: () => void;
};

/** When the rev counts as ended though the browser never said so. It lasts 3.57s. */
const LATEST_REV_END_MS = 5_000;

/**
 * Covers the whole window while an app opens, with Enzo's dial revving once. It
 * shows for as long as its caller renders it, and the caller keeps what is under
 * it out of reach.
 */
export function OpeningScreen({ onRevEnd }: OpeningScreenProps) {
  const told = useRef(false);
  // Every part of the dial ends its own animation, so this is called more than once.
  const endRev = () => {
    if (!told.current) {
      told.current = true;
      onRevEnd?.();
    }
  };

  const endRevFromEffect = useEffectEvent(endRev);
  useEffect(() => {
    // styles.css stops the rev then, so no animation end comes.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      endRevFromEffect();
      return;
    }
    const timer = setTimeout(() => endRevFromEffect(), LATEST_REV_END_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      data-slot="opening-screen"
      role="status"
      // Above the toasts and the dialogs. The strip at the top is the phone's status bar.
      className="fixed inset-0 z-60 flex items-center justify-center bg-background text-foreground before:fixed before:inset-x-0 before:top-0 before:h-[env(safe-area-inset-top)] before:bg-status-bar"
    >
      <div aria-hidden="true" className="flex flex-col items-center gap-4">
        <Dial startup onAnimationEnd={endRev} className="size-24" />
        <span className="text-2xl font-semibold">Enzo</span>
      </div>
      <span className="sr-only">Opening Enzo</span>
    </div>
  );
}
