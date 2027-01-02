// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ArrowRight, Pencil } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { Menu } from "./Menu.tsx";

// The list shows only once it is opened, and in a portal, which a string render leaves out.

const name = "Open the menu for Run 6 miles";

const edit = { label: "Edit task", icon: <Pencil /> };
const move = { label: "Move to tomorrow", icon: <ArrowRight /> };
const remove = { label: "Delete task", destructive: true as const };

/** A menu with these actions, which notes the label of each one that is called. */
function renderMenu(actions: (typeof edit | typeof remove)[] = [edit, move, remove]) {
  const onSelect = vi.fn();
  const items = actions.map((action) => ({ ...action, onSelect: () => onSelect(action.label) }));
  render(<Menu label={name} items={items} />);
  return { onSelect, user: userEvent.setup() };
}

const button = () => screen.getByRole("button", { name });

const hasFocus = (element: HTMLElement) =>
  waitFor(() => expect(document.activeElement).toBe(element));

/** Opens the list by keyboard, and waits until the first item, which it gives, has the focus. */
async function openByKeyboard(user: ReturnType<typeof userEvent.setup>) {
  await user.tab();
  expect(document.activeElement).toBe(button());
  await user.keyboard("{Enter}");
  const [first] = await screen.findAllByRole("menuitem");
  if (!first) {
    throw new Error("The menu has no items.");
  }
  await hasFocus(first);
  return first;
}

afterEach(cleanup);

describe("Menu, opened", () => {
  it.each(["click", "{Enter}", " "])("opens on '%s'", async (how) => {
    const { user } = renderMenu();
    expect(screen.queryByRole("menu")).toBeNull();

    if (how === "click") {
      await user.click(button());
    } else {
      await user.tab();
      await user.keyboard(how);
    }
    expect(await screen.findByRole("menu")).toBeTruthy();
  });

  it.each([
    { key: "Enter", calls: [["Move to tomorrow"]] },
    { key: "Escape", calls: [] },
  ])("closes on $key after moving down, calling $calls", async ({ key, calls }) => {
    const { user, onSelect } = renderMenu();
    await openByKeyboard(user);

    await user.keyboard("{ArrowDown}");
    await hasFocus(screen.getByRole("menuitem", { name: "Move to tomorrow" }));
    await user.keyboard(`{${key}}`);

    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(onSelect.mock.calls).toEqual(calls);
    await hasFocus(button());
  });

  it("neither picks nor opens on the repeats of a held Enter", async () => {
    const { user, onSelect } = renderMenu();
    const first = await openByKeyboard(user);

    fireEvent.keyDown(first, { key: "Enter", repeat: true });
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeNull();

    fireEvent.keyDown(first, { key: "Enter" });
    expect(onSelect.mock.calls).toEqual([["Edit task"]]);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    // A browser clicks a button on each repeat, unless the key is prevented.
    expect(fireEvent.keyDown(button(), { key: "Enter", repeat: true })).toBe(false);
  });

  it.each([
    {
      kinds: "both kinds",
      actions: [edit, move, remove],
      parts: ["Edit task", "Move to tomorrow", "hairline", "Delete task"],
    },
    {
      kinds: "no destructive item",
      actions: [edit, move],
      parts: ["Edit task", "Move to tomorrow"],
    },
    { kinds: "only a destructive item", actions: [remove], parts: ["Delete task"] },
  ])("with $kinds, lists $parts", async ({ actions, parts }) => {
    const { user } = renderMenu(actions);
    await openByKeyboard(user);

    const shown = screen
      .getByRole("menu")
      .querySelectorAll('[role="menuitem"], [role="separator"]');
    expect(
      [...shown].map((part) =>
        part.getAttribute("role") === "separator" ? "hairline" : part.textContent,
      ),
    ).toEqual(parts);

    for (const item of screen.getAllByRole("menuitem")) {
      const destructive = item.textContent === "Delete task";
      expect(item.querySelectorAll("svg")).toHaveLength(1);
      expect(item.querySelector(".lucide-trash-2") !== null).toBe(destructive);
      expect(item.classList.contains("text-destructive")).toBe(destructive);
    }
  });

  it("has items that suit a finger and show the focus ring, in a list at the button's right edge", async () => {
    const { user } = renderMenu();
    await openByKeyboard(user);

    for (const item of screen.getAllByRole("menuitem")) {
      expect([...item.classList]).toEqual(
        expect.arrayContaining([
          "min-h-(--row-h)",
          "pointer-coarse:min-h-11",
          "focus-visible:ring-2",
          "focus-visible:ring-ring",
        ]),
      );
    }
    const list = screen.getByRole("menu");
    expect([...list.classList]).toEqual(expect.arrayContaining(["w-56", "shadow-overlay"]));
    // It ends before the phone's status bar and home indicator, and scrolls.
    expect([...list.classList]).toEqual(
      expect.arrayContaining([
        "max-h-[calc(var(--available-height)-max(env(safe-area-inset-top),env(safe-area-inset-bottom)))]",
        "overflow-y-auto",
      ]),
    );
    expect(list.dataset.align).toBe("end");
  });
});

describe("Menu, in the gallery", () => {
  it.each([
    {
      label: "At the end of a row",
      items: ["Edit task", "Move to tomorrow", "Move to another day", "Delete task"],
    },
    { label: "No destructive item", items: ["Edit task", "Move to tomorrow"] },
  ])("shows '$label', and names what was picked", async ({ label, items }) => {
    const entry = entries.find((entry) => entry.name === "Menu");
    const example = entry?.examples.find((example) => example.label === label);
    render(example?.render());
    const user = userEvent.setup();
    expect(screen.getByText("Nothing picked yet.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /^Open the menu for / }));
    const shown = await screen.findAllByRole("menuitem");
    expect(shown.map((item) => item.textContent)).toEqual(items);

    await user.click(screen.getByRole("menuitem", { name: "Move to tomorrow" }));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(screen.getByText("Picked: Move to tomorrow.")).toBeTruthy();
  });
});
