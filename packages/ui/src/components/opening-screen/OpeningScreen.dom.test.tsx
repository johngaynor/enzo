// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpeningScreen } from "./OpeningScreen.tsx";

/** jsdom has no `matchMedia`. */
function stubReducedMotion(reduced: boolean) {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: reduced && media === "(prefers-reduced-motion: reduce)",
  }));
}

/**
 * Ends the animation of one part of the dial. The event reaches the dial by bubbling.
 * jsdom has no `animation` style, so React listens for the prefixed name.
 */
function endAnimationOf(part: "circle" | "polygon") {
  const element = document.querySelector(`[data-slot="dial"] ${part}`);
  fireEvent(element as Element, new Event("webkitAnimationEnd", { bubbles: true }));
}

const pass = (milliseconds: number) => act(() => vi.advanceTimersByTime(milliseconds));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("onRevEnd", () => {
  it.each([
    {
      when: "on the dial's animation end",
      reduced: false,
      before: 0,
      end: () => endAnimationOf("circle"),
    },
    { when: "at the start under reduced motion", reduced: true, before: 1, end: () => {} },
    {
      when: "after 5 seconds when no animation end came",
      reduced: false,
      before: 0,
      end: () => pass(1),
    },
  ])("is called once $when, and never again", ({ reduced, before, end }) => {
    stubReducedMotion(reduced);
    const onRevEnd = vi.fn();
    render(
      <StrictMode>
        <OpeningScreen onRevEnd={onRevEnd} />
      </StrictMode>,
    );
    expect(onRevEnd).toHaveBeenCalledTimes(before);

    pass(4_999);
    expect(onRevEnd).toHaveBeenCalledTimes(before);
    end();
    expect(onRevEnd).toHaveBeenCalledTimes(1);

    // Each part of the dial sends an event of its own.
    endAnimationOf("polygon");
    pass(10_000);
    expect(onRevEnd).toHaveBeenCalledTimes(1);
  });

  it("is the latest one, and a new one doesn't start the 5 seconds again", () => {
    stubReducedMotion(false);
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = render(<OpeningScreen onRevEnd={first} />);

    pass(3_000);
    rerender(<OpeningScreen onRevEnd={latest} />);
    pass(1_999);
    expect(latest).not.toHaveBeenCalled();
    pass(1);

    expect(latest).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });
});
