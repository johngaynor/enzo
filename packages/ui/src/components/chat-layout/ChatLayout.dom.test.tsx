// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatLayout } from "./ChatLayout.tsx";

// jsdom lays nothing out, so the page's height and place are made up.
const windowHeight = 800;
let pageHeight: number;
let scrolledTo: number;
const scrollTo = vi.fn(({ top }: { top: number }) => {
  scrolledTo = top - windowHeight;
});

beforeEach(() => {
  pageHeight = 2000;
  scrolledTo = 1200;
  scrollTo.mockClear();
  vi.stubGlobal("innerHeight", windowHeight);
  vi.stubGlobal("scrollTo", scrollTo);
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => scrolledTo);
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockImplementation(() => pageHeight);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const layout = (turns: number, answer: string) => (
  <ChatLayout label="Conversation" turns={turns} box={null}>
    {answer}
  </ChatLayout>
);

/** Scrolls as John does. */
function scrollBy(distance: number) {
  scrolledTo += distance;
  fireEvent.scroll(window);
}

describe("ChatLayout, scrolling", () => {
  it("stays where it is when it first shows", () => {
    render(layout(3, "Two"));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it.each([
    { from: "at the end", up: 0, follows: true },
    { from: "48px above the end", up: 48, follows: true },
    { from: "further up", up: 49, follows: false },
  ])("follows a growing answer when John is $from: $follows", ({ up, follows }) => {
    const { rerender } = render(layout(1, "Two"));
    scrollBy(-up);

    // Far more than 48px at once: only where John was before it counts.
    pageHeight = 2500;
    rerender(layout(1, "Two deliverables are left."));

    expect(scrollTo.mock.calls).toEqual(follows ? [[{ top: 2500 }]] : []);
  });

  it("goes to the end for a new question from anywhere, and follows its answer", () => {
    const { rerender } = render(layout(1, "Two"));
    scrollBy(-900);

    pageHeight = 2100;
    rerender(layout(2, "Two"));
    expect(scrollTo.mock.calls).toEqual([[{ top: 2100 }]]);

    // The browser hasn't told of the scroll yet.
    pageHeight = 2200;
    rerender(layout(2, "Two are left."));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2200 });
  });
});
