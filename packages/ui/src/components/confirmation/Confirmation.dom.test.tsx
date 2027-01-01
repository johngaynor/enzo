// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { Button } from "../button/Button.tsx";
import { Menu } from "../menu/Menu.tsx";
import { Confirmation, type ConfirmationProps } from "./Confirmation.tsx";

// An open confirmation is in a portal, which a string render leaves out.

type Options = Partial<Pick<ConfirmationProps, "confirmLabel" | "destructive" | "alternative">>;

type ScreenProps = Options &
  Pick<ConfirmationProps, "onConfirm" | "onOpenChange"> & { from: "button" | "menu" };

/** A screen that asks before it deletes a goal. */
function GoalScreen({ from, onOpenChange, ...options }: ScreenProps) {
  const [open, setOpen] = useState(false);
  const ask = () => setOpen(true);
  return (
    <>
      {from === "menu" ? (
        <Menu label="Open" items={[{ label: "Delete", destructive: true, onSelect: ask }]} />
      ) : (
        <Button onClick={ask}>Open</Button>
      )}
      <Confirmation
        open={open}
        onOpenChange={(next) => {
          onOpenChange(next);
          setOpen(next);
        }}
        title="Delete this goal?"
        confirmLabel="Delete goal"
        {...options}
      >
        Its 5 deliverables will be deleted.
      </Confirmation>
    </>
  );
}

/** Opens the confirmation by keyboard, and waits until Cancel has the focus. */
async function openConfirmation({
  from = "button",
  ...options
}: Options & { from?: "button" | "menu" } = {}) {
  const onConfirm = vi.fn();
  const onOpenChange = vi.fn();
  const user = userEvent.setup();
  render(<GoalScreen from={from} onConfirm={onConfirm} onOpenChange={onOpenChange} {...options} />);
  await user.tab();
  await user.keyboard("{Enter}");
  if (from === "menu") {
    const item = await screen.findByRole("menuitem", { name: "Delete" });
    await waitFor(() => expect(document.activeElement).toBe(item));
    await user.keyboard("{Enter}");
  }
  const box = await screen.findByRole("alertdialog", {
    name: "Delete this goal?",
    description: "Its 5 deliverables will be deleted.",
  });
  const button = (name: string) => within(box).getByRole("button", { name });
  await waitFor(() => expect(document.activeElement).toBe(button("Cancel")));
  return { box, button, onConfirm, onOpenChange, user };
}

const labels = (box: HTMLElement) =>
  within(box)
    .getAllByRole("button")
    .map((button) => button.textContent);

afterEach(cleanup);

describe("Confirmation, opened", () => {
  it("is an alert dialog with its title and text, Cancel, and a delete with a bin", async () => {
    const { box, button } = await openConfirmation();
    expect(labels(box)).toEqual(["Cancel", "Delete goal"]);
    expect(box.querySelectorAll("svg")).toHaveLength(1);
    expect(button("Delete goal").querySelector(".lucide-trash-2")).not.toBeNull();
    expect(button("Delete goal").classList.contains("text-destructive")).toBe(true);
    expect(button("Cancel").classList.contains("text-destructive")).toBe(false);
  });

  it.each([
    { by: "the confirming button", press: "Delete goal", confirms: 1, closes: true },
    { by: "Cancel", press: "Cancel", confirms: 0, closes: true },
    { by: "Escape", keys: "{Escape}", confirms: 0, closes: true },
    { by: "Enter straight after opening", keys: "{Enter}", confirms: 0, closes: true },
    { by: "a press outside", outside: true, confirms: 0, closes: false },
  ])("on $by, calls onConfirm $confirms times, and closes: $closes", async (row) => {
    const { button, onConfirm, onOpenChange, user } = await openConfirmation();
    if (row.press) {
      await user.click(button(row.press));
    }
    if (row.keys) {
      await user.keyboard(row.keys);
    }
    if (row.outside) {
      // It covers the window, so a press beside the box lands on it.
      await user.click(document.querySelector('[data-slot="dialog-viewport"]') as Element);
    }

    expect(onConfirm).toHaveBeenCalledTimes(row.confirms);
    expect(onOpenChange.mock.calls).toEqual(row.closes ? [[false]] : []);
    await waitFor(() => expect(screen.queryByRole("alertdialog") === null).toBe(row.closes));
  });

  it("gives Cancel the focus when a menu's item opened it too", async () => {
    const { onConfirm, user } = await openConfirmation({ from: "menu" });
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("presses no button by an Enter that is still held", async () => {
    const { button } = await openConfirmation({
      alternative: { label: "Drop goal", onSelect: vi.fn() },
    });
    for (const name of ["Cancel", "Drop goal", "Delete goal"]) {
      // `fireEvent` gives false for an event that was prevented.
      expect(fireEvent.keyDown(button(name), { key: "Enter", repeat: true })).toBe(false);
      expect(fireEvent.keyDown(button(name), { key: "Enter" })).toBe(true);
    }
  });

  it("does nothing more on a press while it fades out", async () => {
    const onSelect = vi.fn();
    const { button, onConfirm, onOpenChange } = await openConfirmation({
      alternative: { label: "Drop goal", onSelect },
    });
    const pressed = ["Delete goal", "Delete goal", "Drop goal", "Cancel"].map(button);
    // jsdom has no animations. One that never ends keeps the box in the page.
    const fading = { finished: new Promise(() => {}) } as unknown as Animation;
    Element.prototype.getAnimations = () => [fading];
    try {
      for (const element of pressed) {
        fireEvent.click(element);
        expect(element.isConnected).toBe(true);
      }
    } finally {
      Reflect.deleteProperty(Element.prototype, "getAnimations");
    }
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onOpenChange.mock.calls).toEqual([[false]]);
  });

  it("can hold one other way out, which closes it without confirming", async () => {
    const onSelect = vi.fn();
    const { box, button, onConfirm, onOpenChange, user } = await openConfirmation({
      alternative: { label: "Drop goal", onSelect },
    });
    expect(labels(box)).toEqual(["Cancel", "Drop goal", "Delete goal"]);
    expect([...button("Drop goal").classList]).toEqual(
      expect.arrayContaining(["border", "border-input", "text-foreground"]),
    );

    await user.click(button("Drop goal"));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onOpenChange.mock.calls).toEqual([[false]]);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("can confirm what isn't a delete, with a primary button and no bin", async () => {
    const { box, button } = await openConfirmation({
      confirmLabel: "Drop goal",
      destructive: false,
    });
    expect(button("Drop goal").classList.contains("bg-primary")).toBe(true);
    expect(box.querySelector("svg")).toBeNull();
  });
});

describe("Confirmation, in the gallery", () => {
  const goal = ["Cancel", "Drop goal", "Delete goal"];
  const deliverable = ["Cancel", "Delete deliverable"];
  const drop = ["Cancel", "Drop goal"];

  it.each([
    {
      label: "Delete a goal",
      opener: "Delete goal",
      title: "Delete this goal?",
      buttons: goal,
      before: "Not deleted",
      after: { "Delete goal": "Deleted", "Drop goal": "Dropped" },
    },
    {
      label: "Delete a deliverable",
      opener: "Delete deliverable",
      title: "Delete this deliverable?",
      buttons: deliverable,
      before: "Not deleted",
      after: { "Delete deliverable": "Deleted" },
    },
    {
      label: "Drop a goal",
      opener: "Drop goal",
      title: "Drop this goal?",
      buttons: drop,
      before: "Not dropped",
      after: { "Drop goal": "Dropped" },
    },
  ])("$label says what was done", async ({ label, opener, title, buttons, before, after }) => {
    const examples = entries.find((entry) => entry.name === "Confirmation")?.examples ?? [];
    expect(examples).toHaveLength(3);
    const example = examples.find((example) => example.label === label);

    for (const [press, line] of [["Cancel", before], ...Object.entries(after)] as const) {
      render(example?.render());
      const user = userEvent.setup();
      expect(screen.getByText(before)).toBeTruthy();

      await user.click(screen.getByRole("button", { name: opener }));
      const box = await screen.findByRole("alertdialog", { name: title });
      expect(labels(box)).toEqual(buttons);
      await user.click(within(box).getByRole("button", { name: press }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      expect(screen.getByText(line)).toBeTruthy();
      cleanup();
    }
  });
});
