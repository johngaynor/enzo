// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ClearOfEdges } from "./ClearOfEdges.tsx";

const root = document.documentElement;

afterEach(() => {
  cleanup();
  root.removeAttribute("style");
});

it("leaves 5px at each edge, and the phone's insets too, also once it is turned", () => {
  const { container } = render(<ClearOfEdges>{(room) => JSON.stringify(room)}</ClearOfEdges>);
  const room = () => JSON.parse(container.textContent ?? "");
  expect(room()).toEqual({ top: 5, right: 5, bottom: 5, left: 5 });

  root.style.setProperty("--inset-left", "59px");
  root.style.setProperty("--inset-bottom", "21px");
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
  expect(room()).toEqual({ top: 5, right: 5, bottom: 26, left: 64 });
});
