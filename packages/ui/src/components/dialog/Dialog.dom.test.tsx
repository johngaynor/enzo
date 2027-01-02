// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { Button } from "../button/Button.tsx";
import { TextArea } from "../text-area/TextArea.tsx";
import { TextField } from "../text-field/TextField.tsx";
import { Dialog } from "./Dialog.tsx";

// An open dialog is in a portal, which a string render leaves out.

type Spies = { onOpenChange: (open: boolean) => void; onSubmit?: () => void };

/** A screen that adds a goal. A submit never closes its dialog, and asks for a title. */
function GoalScreen({ onOpenChange, onSubmit }: Spies) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string>();
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      <Button>After</Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          onOpenChange(next);
          setOpen(next);
        }}
        title="Add goal"
        onSubmit={
          onSubmit &&
          (() => {
            onSubmit();
            setError(title ? undefined : "Enter a title.");
          })
        }
        actions={
          <>
            <Button variant="ghost">Cancel</Button>
            <Button variant="primary" type="submit">
              Save
            </Button>
          </>
        }
      >
        <TextField label="Title" value={title} onValueChange={setTitle} error={error} />
        <TextField label="Place" />
        <TextArea label="Why" />
      </Dialog>
    </>
  );
}

const field = (name: string) => screen.getByRole("textbox", { name });
const button = (name: string) => screen.getByRole("button", { name });

/** The part with this `data-slot`, which has to be there. */
function part(slot: string) {
  const found = document.querySelector(`[data-slot="${slot}"]`);
  if (!found) {
    throw new Error(`There is no ${slot}`);
  }
  return found;
}

/** Opens the dialog, and waits until its first field has the focus. */
async function openDialog({ form = true } = {}) {
  const onOpenChange = vi.fn();
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(<GoalScreen onOpenChange={onOpenChange} onSubmit={form ? onSubmit : undefined} />);
  await user.click(button("Open"));
  const dialog = await screen.findByRole("dialog", { name: "Add goal" });
  await waitFor(() => expect(document.activeElement).toBe(field("Title")));
  return { dialog, onOpenChange, onSubmit, user };
}

afterEach(cleanup);

describe("Dialog, opened", () => {
  it("is named by its title, and shows its body and actions", async () => {
    const { dialog } = await openDialog();
    for (const shown of [field("Title"), field("Why"), button("Cancel"), button("Save")]) {
      expect(dialog.contains(shown)).toBe(true);
    }
  });

  it("keeps Tab and Shift+Tab inside", async () => {
    const { user } = await openDialog();
    await user.tab({ shift: true });
    await waitFor(() => expect(document.activeElement).toBe(button("Save")));
    await user.tab();
    await waitFor(() => expect(document.activeElement).toBe(field("Title")));
  });

  it("closes on Escape, and puts the focus back where it was", async () => {
    const { user, onOpenChange } = await openDialog();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onOpenChange.mock.calls).toEqual([[false]]);
    await waitFor(() => expect(document.activeElement).toBe(button("Open")));
  });

  it("stays open on a press outside, with what was typed", async () => {
    const { user, onOpenChange } = await openDialog();
    await user.type(field("Title"), "Run 6 miles");
    // It covers the window, so a press beside the dialog lands on it.
    await user.click(part("dialog-viewport"));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(field("Title")).toHaveProperty("value", "Run 6 miles");
  });

  it.each([
    { by: "Enter in a text field", keys: "{Enter}", press: undefined },
    { by: "the submit button", keys: undefined, press: "Save" },
  ])("submits once by $by, without a reload, and stays open", async ({ keys, press }) => {
    const { user, onSubmit } = await openDialog();
    const prevented: boolean[] = [];
    const listen = (event: Event) => prevented.push(event.defaultPrevented);
    window.addEventListener("submit", listen);

    await user.type(field("Title"), "Run 6 miles");
    if (keys) {
      await user.keyboard(keys);
    }
    if (press) {
      await user.click(button(press));
    }
    window.removeEventListener("submit", listen);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(prevented).toEqual([true]);
    expect(screen.queryByRole("dialog")).not.toBeNull();
  });

  it("can show a field's error after a submit", async () => {
    const { user, dialog } = await openDialog();
    expect(within(dialog).queryByText("Enter a title.")).toBeNull();
    await user.keyboard("{Enter}");
    expect(within(dialog).queryByText("Enter a title.")).not.toBeNull();
  });

  it("ignores a held Enter, except where it adds lines", async () => {
    await openDialog();
    // `fireEvent` gives false for an event that was prevented.
    const held = { key: "Enter", repeat: true };
    expect(fireEvent.keyDown(field("Title"), held)).toBe(false);
    expect(fireEvent.keyDown(field("Title"), { key: "Enter" })).toBe(true);
    expect(fireEvent.keyDown(field("Why"), held)).toBe(true);
  });

  it("has a form only when it is given onSubmit", async () => {
    await openDialog({ form: false });
    expect(document.querySelector("form")).toBeNull();
    cleanup();
    await openDialog();
    expect(document.querySelector("form")).not.toBeNull();
  });

  it("is a sheet on a phone and a centred box from 768px, and only its body scrolls", async () => {
    const { dialog } = await openDialog();
    const has = (element: Element, classes: string) =>
      expect([...element.classList]).toEqual(expect.arrayContaining(classes.split(" ")));

    has(part("dialog-backdrop"), "fixed inset-0 bg-scrim");
    has(part("dialog-viewport"), "fixed inset-0 flex items-end justify-center md:items-center");
    has(dialog, "flex max-h-full w-full flex-col md:max-w-md");
    has(dialog, "rounded-t-xl md:rounded-xl bg-popover shadow-overlay");
    // Clear of the phone's status bar and home indicator.
    has(part("dialog-viewport"), "pt-[calc(--spacing(8)+env(safe-area-inset-top))] md:p-8");
    has(dialog, "pt-5 pb-[calc(--spacing(5)+env(safe-area-inset-bottom))] md:pb-5");
    has(part("dialog-title"), "shrink-0 text-lg font-semibold");
    has(part("dialog-body"), "min-h-0 overflow-y-auto");
    has(part("dialog-actions"), "shrink-0 flex-wrap justify-end");
    // Between the dialog and its body, the form has to shrink too, or the body never scrolls.
    has(part("dialog-body").parentElement as Element, "flex min-h-0 flex-col");

    expect(part("dialog-body").contains(part("dialog-title"))).toBe(false);
    expect(part("dialog-body").contains(part("dialog-actions"))).toBe(false);
  });
});

describe("Dialog, in the gallery", () => {
  it.each([
    { label: "With a form", name: "Add goal", error: false, lessons: 0 },
    { label: "With an error", name: "Edit task", error: true, lessons: 0 },
    { label: "Taller than the window", name: "Name lessons", error: false, lessons: 30 },
  ])("$label opens from $name", async ({ label, name, error, lessons }) => {
    const examples = entries.find((entry) => entry.name === "Dialog")?.examples ?? [];
    expect(examples).toHaveLength(3);
    render(examples.find((example) => example.label === label)?.render());
    await userEvent.setup().click(button(name));

    const dialog = await screen.findByRole("dialog", { name });
    expect(dialog.querySelector("form")).not.toBeNull();
    expect(within(dialog).queryByText("Enter a title.") !== null).toBe(error);
    expect(within(dialog).queryAllByRole("textbox", { name: /^Lesson \d+$/ })).toHaveLength(
      lessons,
    );
  });
});
