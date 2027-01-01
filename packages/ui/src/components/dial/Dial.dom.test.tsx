// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { dialGallery } from "./Dial.gallery.tsx";

function open(label: string) {
  const example = dialGallery.examples.find((one) => one.label === label);
  if (!example) {
    throw new Error(`no example ${label}`);
  }
  render(example.render());
}

const dial = () => screen.getByRole("img", { name: "Enzo" });

afterEach(cleanup);

describe("the Dial's gallery entry", () => {
  it.each([
    { label: "At rest, 16px", sizeClass: "size-4" },
    { label: "At rest, 24px", sizeClass: "size-6" },
    { label: "At rest, 48px", sizeClass: "size-12" },
  ])("shows the dial $label", ({ label, sizeClass }) => {
    open(label);
    expect(dial().classList).toContain(sizeClass);
    expect(dial().hasAttribute("data-startup")).toBe(false);
  });

  it("plays the startup again on Replay", async () => {
    open("Startup");
    const first = dial();
    expect(first.hasAttribute("data-startup")).toBe(true);

    await userEvent.setup().click(screen.getByRole("button", { name: "Replay" }));

    // Only a new element starts its animation again.
    expect(dial()).not.toBe(first);
    expect(dial().hasAttribute("data-startup")).toBe(true);
  });
});
