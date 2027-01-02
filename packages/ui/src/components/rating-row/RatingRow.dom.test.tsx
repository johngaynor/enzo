// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { RatingRow } from "./RatingRow.tsx";

// What a press and the arrow keys do, which a string render can't show.

/** A row with 4 pressed, which keeps what is pressed next, as a screen would. */
function StressRow({
  onValueChange,
  disabled,
}: {
  onValueChange: (value: number) => void;
  disabled?: boolean;
}) {
  const [value, setValue] = useState<number | null>(4);
  return (
    <RatingRow
      label="Stress right now"
      name="Stress"
      value={value}
      onValueChange={(next) => {
        onValueChange(next);
        setValue(next);
      }}
      disabled={disabled}
    />
  );
}

function renderRow({ disabled }: { disabled?: boolean } = {}) {
  const onValueChange = vi.fn();
  render(<StressRow onValueChange={onValueChange} disabled={disabled} />);
  return { onValueChange, user: userEvent.setup() };
}

type User = ReturnType<typeof userEvent.setup>;

const button = (number: number) => screen.getByRole("button", { name: `Stress ${number} of 5` });

const pressed = () =>
  screen.queryAllByRole("button", { pressed: true }).map((element) => element.textContent);

afterEach(cleanup);

describe("RatingRow, pressed", () => {
  it.each([
    { how: "a click", press: (user: User) => user.click(button(2)) },
    { how: "Space", press: (user: User) => user.keyboard("[Space]") },
    { how: "Enter", press: (user: User) => user.keyboard("[Enter]") },
  ])("gives the number once after $how, and nothing when pressed again", async ({ press }) => {
    const { user, onValueChange } = renderRow();
    button(2).focus();

    await press(user);
    expect(onValueChange.mock.calls).toEqual([[2]]);
    expect(pressed()).toEqual(["2"]);

    await press(user);
    expect(onValueChange.mock.calls).toEqual([[2]]);
    expect(pressed()).toEqual(["2"]);
  });

  it("is reached by Tab, and the arrows move along it without a press", async () => {
    const { user, onValueChange } = renderRow();
    const focused = () => document.activeElement?.textContent;

    await user.tab();
    const start = Number(focused());
    expect(start).toBeGreaterThanOrEqual(1);
    expect(start).toBeLessThan(5);

    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(focused()).toBe(String(start + 1)));
    await user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(focused()).toBe(String(start)));
    expect(onValueChange).not.toHaveBeenCalled();
    expect(pressed()).toEqual(["4"]);
  });
});

describe("RatingRow, disabled", () => {
  it.each([
    {
      how: "a click on each",
      press: async (user: User) => {
        for (const number of [1, 2, 3, 4, 5]) {
          await user.click(button(number));
        }
      },
    },
    { how: "Tab then Space", press: (user: User) => user.keyboard("[Tab][Space]") },
    { how: "Tab then Enter", press: (user: User) => user.keyboard("[Tab][Enter]") },
  ])("gives nothing after $how, and keeps the pressed number", async ({ press }) => {
    const { user, onValueChange } = renderRow({ disabled: true });

    await press(user);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(pressed()).toEqual(["4"]);
    // A press on 4 never gives a number, so the focus shows that the keys reached no button.
    expect(screen.getAllByRole("button")).not.toContain(document.activeElement);
  });
});

describe("RatingRow, in the gallery", () => {
  it("shows 'Disabled' with a number pressed, which a click doesn't change", async () => {
    const examples = entries.find((entry) => entry.name === "RatingRow")?.examples ?? [];
    render(examples.find((shown) => shown.label === "Disabled")?.render());
    expect(screen.getAllByRole("button")).toHaveLength(5);
    expect(pressed()).toEqual(["4"]);

    await userEvent.setup().click(button(2));
    expect(pressed()).toEqual(["4"]);
  });

  it.each([
    { label: "None pressed", first: [] },
    { label: "One pressed", first: ["4"] },
  ])("shows '$label', which can be pressed", async ({ label, first }) => {
    const examples = entries.find((entry) => entry.name === "RatingRow")?.examples ?? [];
    const example = examples.find((shown) => shown.label === label);
    render(example?.render());
    expect(screen.getAllByRole("button")).toHaveLength(5);
    expect(pressed()).toEqual(first);

    await userEvent.setup().click(button(2));
    expect(pressed()).toEqual(["2"]);
  });
});
