// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MoneyField } from "./MoneyField.tsx";

// What typing gives the screen, which a string render can't show.

/** A field that keeps what is typed, as a screen would. */
function Form({ onValueChange }: { onValueChange: (...given: unknown[]) => void }) {
  const [value, setValue] = useState("");
  return (
    <MoneyField
      label="Cash"
      value={value}
      onValueChange={(...given) => {
        onValueChange(...given);
        setValue(given[0]);
      }}
    />
  );
}

afterEach(cleanup);

describe("MoneyField, typed in", () => {
  it.each(["4,210.55", "007.5", "$12 abc"])("gives '%s' as it was typed", async (text) => {
    const onValueChange = vi.fn();
    render(<Form onValueChange={onValueChange} />);
    const input = screen.getByLabelText<HTMLInputElement>("Cash");

    await userEvent.setup().type(input, text);
    expect(onValueChange.mock.lastCall).toEqual([text]);
    expect(input.value).toBe(text);
  });
});
