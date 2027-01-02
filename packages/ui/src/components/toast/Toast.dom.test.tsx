// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { type ToastOptions, ToastProvider, useToast } from "./Toast.tsx";

// A toast shows only once it is called for, and in a portal, which a string render leaves out.

const frozen = "Snapshot frozen.";
const moved = "Spanish lesson 14 moved to Fri 15 Jan.";

type User = ReturnType<typeof userEvent.setup>;

function ShowButton({ name, toast }: { name: string; toast: ToastOptions }) {
  const show = useToast();
  return (
    <button type="button" onClick={() => show(toast)}>
      {name}
    </button>
  );
}

/** A screen with a button for a plain toast, and one for a toast with an action. */
function renderScreen() {
  const onSelect = vi.fn();
  render(
    <ToastProvider>
      <ShowButton name="Freeze" toast={{ text: frozen }} />
      <ShowButton name="Move" toast={{ text: moved, action: { label: "Undo move", onSelect } }} />
    </ToastProvider>,
  );
  return { onSelect, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const button = (name: string) => screen.getByRole("button", { name });
const part = (slot: string) => document.querySelector(`[data-slot="${slot}"]`);
const classesOf = (element: Element | null) => [...(element?.classList ?? [])];

/** Lets this many milliseconds go by. */
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  // After each user event Testing Library waits on a timer, which it moves only through a global `jest`.
  vi.stubGlobal("jest", { advanceTimersByTime: vi.advanceTimersByTime });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Toast", () => {
  it("shows its text with the success icon, in a live region, and leaves the focus alone", async () => {
    const { user } = renderScreen();
    // A screen reader hears only what is added to a region that it knows already.
    const region = document.querySelector('[aria-live="polite"]');
    expect(region).not.toBeNull();

    await user.click(button("Freeze"));
    await pass(1_000);

    const text = screen.getByText(frozen);
    expect(region?.contains(text)).toBe(true);
    expect(text.closest('[aria-hidden="true"]')).toBeNull();
    expect(classesOf(part("toast")?.querySelector("svg") ?? null)).toContain("text-success");
    expect(document.activeElement).toBe(button("Freeze"));
  });

  it("needs a provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<ShowButton name="Freeze" toast={{ text: frozen }} />)).toThrow(
      "useToast needs a ToastProvider around it.",
    );
    vi.mocked(console.error).mockRestore();
  });

  it.each([
    { kind: "a plain toast", press: "Freeze", text: frozen, time: 5_000 },
    { kind: "a toast with an action", press: "Move", text: moved, time: 10_000 },
  ])("takes $kind away after $time ms", async ({ press, text, time }) => {
    const { user } = renderScreen();
    await user.click(button(press));

    await pass(time - 1);
    expect(screen.queryByText(text)).not.toBeNull();
    await pass(1);
    expect(screen.queryByText(text)).toBeNull();
  });

  it.each([
    {
      what: "pointer",
      putOn: (user: User) => user.hover(screen.getByText(moved)),
      takeOff: (user: User) => user.hover(button("Move")),
    },
    {
      what: "focus",
      putOn: async () => act(() => button("Undo move").focus()),
      takeOff: async () => act(() => button("Move").focus()),
    },
  ])("keeps the time that is left while the $what is on it", async ({ putOn, takeOff }) => {
    const { user } = renderScreen();
    await user.click(button("Move"));
    await pass(3_000);

    await putOn(user);
    await pass(20_000);
    expect(screen.queryByText(moved)).not.toBeNull();

    await takeOff(user);
    await pass(6_999);
    expect(screen.queryByText(moved)).not.toBeNull();
    await pass(1);
    expect(screen.queryByText(moved)).toBeNull();
  });

  it("gives its place to a new toast, which has its own full time", async () => {
    const { user } = renderScreen();
    await user.click(button("Move"));
    await pass(3_000);
    await user.click(button("Freeze"));

    await pass(4_999);
    expect(screen.queryByText(moved)).toBeNull();
    expect(screen.queryByText(frozen)).not.toBeNull();
    await pass(1);
    expect(screen.queryByText(frozen)).toBeNull();
    await pass(10_000);
    expect(part("toast")).toBeNull();
  });

  it.each([
    { how: "a click", press: (user: User) => user.click(button("Undo move")) },
    {
      how: "Tab and Enter",
      press: async (user: User) => {
        for (let i = 0; i < 6 && document.activeElement !== button("Undo move"); i++) {
          await user.tab();
        }
        expect(document.activeElement).toBe(button("Undo move"));
        await user.keyboard("{Enter}");
      },
    },
  ])("calls its action once and goes on $how, and no pause is left", async ({ press }) => {
    const { user, onSelect } = renderScreen();
    await user.click(button("Move"));
    await pass(1_000);
    await press(user);
    await pass(50);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(moved)).toBeNull();

    // Without a user event, which would move the pointer and the focus off by itself.
    act(() => button("Freeze").click());
    await pass(4_999);
    expect(screen.queryByText(frozen)).not.toBeNull();
    await pass(1);
    expect(screen.queryByText(frozen)).toBeNull();
  });

  it("calls its action once when it is pressed twice before it goes", async () => {
    const { user, onSelect } = renderScreen();
    await user.click(button("Move"));
    const undo = button("Undo move");
    act(() => {
      undo.click();
      undo.click();
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("has a ghost button that suits a finger and shows the focus ring", async () => {
    const { user } = renderScreen();
    await user.click(button("Move"));
    expect(classesOf(button("Undo move"))).toEqual(
      expect.arrayContaining([
        "hover:bg-accent",
        "pointer-coarse:min-h-11",
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
      ]),
    );
  });

  it("sits at the bottom, above the phone's tab bar, with a card's edge and shadow", async () => {
    const { user } = renderScreen();
    await user.click(button("Freeze"));

    expect(classesOf(part("toast-viewport"))).toEqual(
      expect.arrayContaining([
        "fixed",
        "inset-x-4",
        "mx-auto",
        "w-fit",
        "max-w-md",
        "bottom-[calc(var(--tabbar-space)+--spacing(4))]",
        "md:bottom-[calc(--spacing(4)+env(safe-area-inset-bottom))]",
      ]),
    );
    const toast = classesOf(part("toast"));
    expect(toast).toEqual(
      expect.arrayContaining(["rounded-lg", "border", "bg-popover", "shadow-raised"]),
    );
    expect(toast).not.toContain("shadow-overlay");
    expect(classesOf(screen.getByText(frozen))).toEqual(
      expect.arrayContaining(["min-w-0", "wrap-anywhere"]),
    );
  });

  it("has every kind in the gallery", async () => {
    const examples = entries.find((entry) => entry.name === "Toast")?.examples ?? [];
    render(examples.map(({ label, render }) => <div key={label}>{render()}</div>));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    const shown: unknown[] = [];
    for (const name of ["Freeze snapshot", "Move to Friday", "Move deliverable"]) {
      await user.click(button(name));
      await pass(50);
      const toast = part("toast");
      shown.push([toast?.querySelector("p")?.textContent, toast?.querySelector("button") !== null]);
    }
    expect(shown).toEqual([
      ["Snapshot frozen.", false],
      ["Spanish lesson 14 moved to Fri 15 Jan.", true],
      [expect.stringMatching(/^First draft of chapter 3, .{80,}\.$/), false],
    ]);
  });
});
