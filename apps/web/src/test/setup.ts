import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// jsdom has no scrolling, and the router restores scroll positions.
window.scrollTo = () => {};
// A row that is moved by keyboard is brought into view.
Element.prototype.scrollIntoView = () => {};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
