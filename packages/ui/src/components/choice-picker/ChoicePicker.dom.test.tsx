// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { ChoicePicker } from "./ChoicePicker.tsx";

// What a press and the arrow keys do, which a string render can't show.

type FormProps = {
  first?: string[];
  unavailable?: string[];
  onValueChange: (value: string[]) => void;
};

/** A picker that keeps what is pressed, as a screen would, and a button after it. */
function Form({ first = [], unavailable, onValueChange }: FormProps) {
  const [value, setValue] = useState(first);
  return (
    <>
      <ChoicePicker
        label="What is adding to it"
        choices={["Work", "Training", "Sleep", "Food"]}
        value={value}
        unavailable={unavailable}
        onValueChange={(next) => {
          onValueChange(next);
          setValue(next);
        }}
      />
      <button type="button">Save</button>
    </>
  );
}

function renderForm(props: Omit<FormProps, "onValueChange"> = {}) {
  const onValueChange = vi.fn();
  const { rerender } = render(<Form {...props} onValueChange={onValueChange} />);
  return {
    onValueChange,
    user: userEvent.setup(),
    setUnavailable: (unavailable: string[]) =>
      rerender(<Form {...props} unavailable={unavailable} onValueChange={onValueChange} />),
  };
}

const button = (name: string) => screen.getByRole("button", { name });

const pressed = () =>
  screen.queryAllByRole("button", { pressed: true }).map((element) => element.textContent);

const focused = () => document.activeElement?.textContent;

afterEach(cleanup);

describe("ChoicePicker, pressed", () => {
  it("gives the whole new list, in the order the choices are shown", async () => {
    const { user, onValueChange } = renderForm();

    await user.click(button("Sleep"));
    expect(onValueChange).toHaveBeenLastCalledWith(["Sleep"]);
    await user.click(button("Work"));
    expect(onValueChange).toHaveBeenLastCalledWith(["Work", "Sleep"]);
    expect(pressed()).toEqual(["Work", "Sleep"]);
    await user.click(button("Work"));
    expect(onValueChange).toHaveBeenLastCalledWith(["Sleep"]);
    await user.click(button("Sleep"));
    expect(onValueChange).toHaveBeenLastCalledWith([]);
    expect(pressed()).toEqual([]);
    expect(onValueChange).toHaveBeenCalledTimes(4);
  });

  it("leaves an unavailable choice as it is, and in the list when it was pressed", async () => {
    const { user, onValueChange } = renderForm({
      first: ["Work"],
      unavailable: ["Work", "Training"],
    });

    await user.click(button("Work"));
    await user.click(button("Training"));
    expect(onValueChange).not.toHaveBeenCalled();

    await user.click(button("Food"));
    expect(onValueChange).toHaveBeenLastCalledWith(["Work", "Food"]);
    await user.click(button("Food"));
    expect(onValueChange).toHaveBeenLastCalledWith(["Work"]);
    expect(pressed()).toEqual(["Work"]);
  });
});

describe("ChoicePicker, by keyboard", () => {
  it.each([
    { unavailable: [], available: ["Work", "Training", "Sleep", "Food"] },
    { unavailable: ["Work"], available: ["Training", "Sleep", "Food"] },
    { unavailable: ["Work", "Sleep"], available: ["Training", "Food"] },
  ])("moves along $available with $unavailable unavailable", async ({ unavailable, available }) => {
    const { user, onValueChange } = renderForm({ unavailable });

    await user.tab();
    expect(focused()).toBe(available[0]);
    for (const next of available.slice(1)) {
      await user.keyboard("{ArrowRight}");
      await waitFor(() => expect(focused()).toBe(next));
    }
    for (const previous of available.slice(0, -1).reverse()) {
      await user.keyboard("{ArrowLeft}");
      await waitFor(() => expect(focused()).toBe(previous));
    }
    expect(onValueChange).not.toHaveBeenCalled();

    await user.keyboard("[Space]");
    expect(onValueChange.mock.calls).toEqual([[[available[0]]]]);
    await user.keyboard("[Enter]");
    expect(onValueChange.mock.calls).toEqual([[[available[0]]], [[]]]);
  });

  it("is still reached when the choice that last had the focus turns unavailable", async () => {
    const { user, setUnavailable } = renderForm();
    await user.tab();
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(focused()).toBe("Training"));
    await user.tab();
    expect(focused()).toBe("Save");

    setUnavailable(["Training"]);
    await user.tab({ shift: true });
    expect(focused()).toBe("Work");
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(focused()).toBe("Sleep"));
  });
});

describe("ChoicePicker, in the gallery", () => {
  const longName = expect.stringMatching(/^Getting everything ready .* right after it$/);

  it.each([
    { label: "None pressed", first: [], disabled: [], after: ["Food"] },
    {
      label: "Several pressed",
      first: ["Work", "Sleep"],
      disabled: [],
      after: ["Work", "Sleep", "Food"],
    },
    {
      label: "Some unavailable",
      first: ["Work"],
      disabled: ["Work", "Training"],
      after: ["Work", "Food"],
    },
    { label: "A very long name", first: [longName], disabled: [], after: ["Food", longName] },
  ])("shows '$label', which can be pressed", async ({ label, first, disabled, after }) => {
    const examples = entries.find((entry) => entry.name === "ChoicePicker")?.examples ?? [];
    const example = examples.find((shown) => shown.label === label);
    render(example?.render());
    const off = screen.getAllByRole("button").filter((element) => element.matches(":disabled"));
    expect(pressed()).toEqual(first);
    expect(off.map((element) => element.textContent)).toEqual(disabled);

    await userEvent.setup().click(button("Food"));
    expect(pressed()).toEqual(after);
  });
});
