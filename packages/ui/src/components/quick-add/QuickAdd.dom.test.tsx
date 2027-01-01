// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuickAdd } from "./QuickAdd.tsx";

/** A screen that keeps what is typed. */
function Screen({ onSubmit, pending }: { onSubmit: () => void; pending: boolean }) {
  const [value, setValue] = useState("");
  return (
    <QuickAdd
      label="New task for today"
      placeholder="Add a task for today"
      submitLabel="Add task"
      value={value}
      onValueChange={setValue}
      onSubmit={onSubmit}
      pending={pending}
    />
  );
}

const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "New task for today" });

function open(pending = false) {
  const onSubmit = vi.fn();
  render(<Screen onSubmit={onSubmit} pending={pending} />);
  return { onSubmit, user: userEvent.setup() };
}

afterEach(cleanup);

describe("QuickAdd, used", () => {
  it.each(["Enter", "the button"])("submits once by %s, without a reload", async (by) => {
    const { onSubmit, user } = open();
    const prevented: boolean[] = [];
    const listen = (event: Event) => prevented.push(event.defaultPrevented);
    window.addEventListener("submit", listen);

    await user.type(field(), "Run 6 miles");
    if (by === "Enter") {
      await user.keyboard("{Enter}");
    } else {
      await user.click(screen.getByRole("button", { name: "Add task" }));
    }
    window.removeEventListener("submit", listen);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(prevented).toEqual([true]);
  });

  it("can be typed in but not submitted while pending", async () => {
    const { onSubmit, user } = open(true);
    await user.type(field(), "Run 6 miles{Enter}");
    // A submit that doesn't go through the disabled button.
    fireEvent.submit(field());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(field().value).toBe("Run 6 miles");
  });

  it("ignores a held Enter", () => {
    open();
    // `fireEvent` gives false for an event that was prevented.
    expect(fireEvent.keyDown(field(), { key: "Enter", repeat: true })).toBe(false);
    expect(fireEvent.keyDown(field(), { key: "Enter" })).toBe(true);
  });
});
