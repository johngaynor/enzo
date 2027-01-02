// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Select } from "./Select.tsx";

// The list shows only once it is opened, and in a portal, which a string render leaves out.

const options = [
  { value: "run", label: "Run a half marathon" },
  { value: "book", label: "Finish the book" },
  { value: "spanish", label: "Hold a conversation in Spanish" },
];

/** A select with the second option picked, which keeps what is picked next. */
function GoalSelect({ onValueChange }: { onValueChange: (value: string) => void }) {
  const [value, setValue] = useState<string | null>("book");
  return (
    <Select
      label="Goal"
      options={options}
      value={value}
      onValueChange={(next) => {
        onValueChange(next);
        setValue(next);
      }}
    />
  );
}

function renderSelect() {
  const onValueChange = vi.fn();
  render(<GoalSelect onValueChange={onValueChange} />);
  return { onValueChange, user: userEvent.setup() };
}

const control = () => screen.getByRole("combobox", { name: "Goal" });

/** Opens the list by keyboard, and waits until the picked option has the focus. */
async function openByKeyboard(user: ReturnType<typeof userEvent.setup>) {
  await user.tab();
  expect(document.activeElement).toBe(control());
  await user.keyboard("{Enter}");
  const picked = await screen.findByRole("option", { name: "Finish the book" });
  await waitFor(() => expect(document.activeElement).toBe(picked));
}

afterEach(cleanup);

describe("Select, opened", () => {
  it("lists the options in the order given, with a tick on the picked one", async () => {
    const { user } = renderSelect();
    await openByKeyboard(user);

    const shown = screen.getAllByRole("option");
    expect(shown.map((option) => option.textContent)).toEqual(options.map(({ label }) => label));
    expect(
      shown.map((option) => option.querySelector('[data-slot="select-tick"] svg') !== null),
    ).toEqual([false, true, false]);
  });

  it("has a list that ends before the phone's status bar and home indicator, and scrolls", async () => {
    const { user } = renderSelect();
    await openByKeyboard(user);

    const list = document.querySelector('[data-slot="select-list"]');
    expect([...(list?.classList ?? [])]).toEqual(
      expect.arrayContaining([
        "max-h-[calc(var(--available-height)-max(env(safe-area-inset-top),env(safe-area-inset-bottom)))]",
        "overflow-y-auto",
      ]),
    );
  });

  it("has options that suit a finger and show the focus ring", async () => {
    const { user } = renderSelect();
    await openByKeyboard(user);

    for (const option of screen.getAllByRole("option")) {
      expect([...option.classList]).toEqual(
        expect.arrayContaining([
          "min-h-(--row-h)",
          "pointer-coarse:min-h-11",
          "focus-visible:ring-2",
          "focus-visible:ring-ring",
        ]),
      );
    }
  });

  it.each([
    { key: "Enter", calls: [["spanish"]], shown: "Hold a conversation in Spanish" },
    { key: "Escape", calls: [], shown: "Finish the book" },
  ])("closes on $key after moving down, and shows '$shown'", async ({ key, calls, shown }) => {
    const { user, onValueChange } = renderSelect();
    await openByKeyboard(user);

    await user.keyboard("{ArrowDown}");
    const next = screen.getByRole("option", { name: "Hold a conversation in Spanish" });
    await waitFor(() => expect(document.activeElement).toBe(next));
    await user.keyboard(`{${key}}`);

    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(onValueChange.mock.calls).toEqual(calls);
    expect(control().textContent).toBe(shown);
  });
});
