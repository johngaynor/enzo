import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// A test that asks for the node environment, such as build.test.ts, has neither of these.
if (typeof window !== "undefined" && typeof Element !== "undefined") {
  // jsdom has no scrolling, and the router restores scroll positions.
  window.scrollTo = () => {};
  // A row that is moved by keyboard is brought into view.
  Element.prototype.scrollIntoView = () => {};
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
