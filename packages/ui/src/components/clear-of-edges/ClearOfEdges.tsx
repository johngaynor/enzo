import { type ReactNode, useSyncExternalStore } from "react";

/** What Base UI leaves between a popup and the window's edge by itself, in pixels. */
const GAP = 5;

/** The room to leave at each side of the window, in pixels, for Base UI's `collisionPadding`. */
export type EdgeRoom = { top: number; right: number; bottom: number; left: number };

export type ClearOfEdgesProps = { children: (room: EdgeRoom) => ReactNode };

/**
 * Gives a popup's positioner the room that the phone's status bar, home indicator
 * and notch need. It places the popup by script, so a class can't tell it. Only
 * this package's own components use it, inside their portal, so that it reads the
 * insets only while the popup is there.
 */
export function ClearOfEdges({ children }: ClearOfEdgesProps) {
  const insets = useSyncExternalStore(onResize, readInsets, () => "");
  const [top = 0, right = 0, bottom = 0, left = 0] = insets
    .split(" ")
    .map((inset) => Number.parseFloat(inset) || 0);
  return children({
    top: GAP + top,
    right: GAP + right,
    bottom: GAP + bottom,
    left: GAP + left,
  });
}

/** Turning the phone changes the insets, and the window's size with them. */
function onResize(changed: () => void) {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
}

/** The four insets as one text, which stays equal while they do. */
function readInsets(): string {
  const style = getComputedStyle(document.documentElement);
  return ["top", "right", "bottom", "left"]
    .map((side) => style.getPropertyValue(`--inset-${side}`).trim() || "0px")
    .join(" ");
}
