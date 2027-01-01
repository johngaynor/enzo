// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PageLayout } from "./PageLayout.tsx";

afterEach(cleanup);

describe("PageLayout, once the dial's startup has ended", () => {
  it.each([
    { name: "rail", index: 0 },
    { name: "top bar", index: 1 },
  ])("has both dials at rest when the one in the $name has played", ({ index }) => {
    const { container } = render(<PageLayout items={[]} />);
    const startups = () =>
      [...container.querySelectorAll('[data-slot="dial"]')].map((dial) =>
        dial.hasAttribute("data-startup"),
      );
    expect(startups()).toEqual([true, true]);

    // The parts are what moves, and their event reaches the dial by bubbling.
    // jsdom has no `animation` style, so React listens for the prefixed name.
    const core = container.querySelectorAll('[data-slot="dial"] circle')[index];
    fireEvent(core as Element, new Event("webkitAnimationEnd", { bubbles: true }));

    expect(startups()).toEqual([false, false]);
  });
});
