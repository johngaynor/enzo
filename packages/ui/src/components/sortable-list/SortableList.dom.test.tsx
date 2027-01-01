// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Checkbox } from "../checkbox/Checkbox.tsx";
import { SortableList } from "./SortableList.tsx";

// A row moves only in answer to events, which a string render doesn't have.

const ROW = 40;
const titles: Record<number, string> = {
  1: "Run 6 miles",
  2: "Write 800 words of chapter 3",
  3: "Spanish lesson 14",
  4: "Call the dentist",
};

const itemsOf = (ids: number[]) =>
  ids.map((id) => {
    const name = titles[id] ?? "";
    return { id, name, row: { title: name, before: <Checkbox label={name} /> } };
  });

/** A list whose caller never takes the new order, unless the test gives it with `show`. */
function renderList(ids = [1, 2, 3, 4]) {
  const onReorder = vi.fn();
  const list = (shown: number[]) => <SortableList items={itemsOf(shown)} onReorder={onReorder} />;
  const { rerender } = render(list(ids));
  return { onReorder, show: (shown: number[]) => rerender(list(shown)) };
}

const rows = () => [...document.querySelectorAll<HTMLElement>('[data-slot="list-row"]')];
const order = () =>
  rows().map((row) => row.querySelector('[data-slot="list-row-title"]')?.textContent);
const titlesOf = (...ids: number[]) => ids.map((id) => titles[id]);
const transforms = () => rows().map((row) => row.style.transform);
const handle = (id: number) => screen.getByRole("button", { name: `Move ${titles[id]}` });
const heard = () => document.querySelector("[aria-live]")?.textContent;
const key = (id: number, name: string, more = {}) =>
  fireEvent.keyDown(handle(id), { key: name, ...more });

/** A pointer event on a handle, at this height on the page. */
const pointer = (type: "Down" | "Move" | "Up" | "Cancel", id: number, clientY = 0, more = {}) =>
  fireEvent[`pointer${type}`](handle(id), {
    pointerId: 1,
    isPrimary: true,
    button: 0,
    buttons: type === "Down" || type === "Move" ? 1 : 0,
    clientY,
    ...more,
  });

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has no layout, no pointer capture and no scrolling. Each row is as tall as the next.
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const index = rows().indexOf(this as HTMLElement);
    return new DOMRect(0, index * ROW, 300, ROW);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("SortableList", () => {
  it("puts a handle before what each row brings, and only the handle stops a touch scrolling", () => {
    renderList();
    for (const [index, row] of rows().entries()) {
      const controls = [...row.querySelectorAll('button, [role="checkbox"]')];
      expect(controls).toEqual([
        handle(index + 1),
        screen.getByRole("checkbox", { name: titles[index + 1] }),
      ]);
    }
    expect([...document.querySelectorAll(".touch-none")]).toEqual([1, 2, 3, 4].map(handle));
    expect(heard()).toBe("");
  });

  it("keeps the handle's target whole, and takes back the room it needs beyond its icon", () => {
    renderList();
    expect([...handle(1).classList]).toEqual(
      expect.arrayContaining([
        "w-(--control-h)",
        "mx-[calc((--spacing(4)-var(--control-h))/2)]",
        // No further than the row's padding and the gap, so that it stays off the box's target.
        "pointer-coarse:min-w-11",
        "pointer-coarse:-ml-3",
        "pointer-coarse:-mr-2",
        "pointer-coarse:md:-ml-4",
        "pointer-coarse:md:-mr-3",
      ]),
    );
  });

  it.each(["mouse", "touch"])("moves a row with a %s, and gives the order once", (pointerType) => {
    const { onReorder } = renderList();
    const more = { pointerType };

    pointer("Down", 4, 140, more);
    expect(handle(4).getAttribute("aria-pressed")).toBe("true");
    expect(handle(4).setPointerCapture).toHaveBeenCalledWith(1);
    // Its top is at 75, past the middle of the third row and not of the second.
    pointer("Move", 4, 95, more);
    expect(transforms()).toEqual(["", "", "translateY(40px)", "translateY(-45px)"]);
    expect(heard()).toBe("Call the dentist, 3 of 4");
    // Above the list, where the row stops at its edge.
    pointer("Move", 4, -60, more);
    const down = "translateY(40px)";
    expect(transforms()).toEqual([down, down, down, "translateY(-120px)"]);
    expect(heard()).toBe("Call the dentist, 1 of 4");
    expect(onReorder).not.toHaveBeenCalled();

    pointer("Up", 4, -60, more);
    expect(onReorder.mock.calls).toEqual([[[4, 1, 2, 3]]]);
    expect(order()).toEqual(titlesOf(4, 1, 2, 3));
    expect(transforms()).toEqual(["", "", "", ""]);
    pointer("Move", 4, 140, more);
    pointer("Up", 4, 140, more);
    expect(onReorder).toHaveBeenCalledTimes(1);
  });

  it("moves a row down as well, and counts how far the page scrolled", () => {
    const { onReorder } = renderList();
    pointer("Down", 1, 20);
    vi.stubGlobal("scrollY", 50);
    // 20 by the pointer and 50 by the page, so its foot is at 110.
    pointer("Move", 1, 40);
    vi.unstubAllGlobals();
    expect(transforms()).toEqual([
      "translateY(70px)",
      "translateY(-40px)",
      "translateY(-40px)",
      "",
    ]);
    pointer("Up", 1, 90);
    expect(onReorder.mock.calls).toEqual([[[2, 3, 1, 4]]]);
  });

  it.each([
    { what: "another button", more: { button: 2 } },
    { what: "a second finger", more: { isPrimary: false, pointerId: 2 } },
    { what: "a Control-click, which opens a menu on a Mac", more: { ctrlKey: true } },
  ])("doesn't pick a row up with $what", ({ more }) => {
    renderList();
    pointer("Down", 4, 140, more);
    expect(handle(4).getAttribute("aria-pressed")).toBe("false");
  });

  it.each([
    { name: "Space", press: " " },
    { name: "Enter", press: "Enter" },
  ])("moves a row with the arrows between two presses of $name", ({ press }) => {
    const { onReorder, show } = renderList();
    act(() => handle(2).focus());

    key(2, "ArrowDown");
    expect(heard()).toBe("");
    // False when the browser's own action, such as scrolling, was stopped.
    expect(key(2, press)).toBe(false);
    key(2, press, { repeat: true });
    expect(handle(2).getAttribute("aria-pressed")).toBe("true");
    const places = [heard()];
    for (const arrow of ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowDown"]) {
      expect(key(2, arrow)).toBe(false);
      places.push(heard());
    }
    expect(places.map((place) => place?.replace(`${titles[2]}, `, ""))).toEqual([
      "2 of 4",
      "1 of 4",
      "1 of 4",
      "2 of 4",
      "3 of 4",
      "4 of 4",
    ]);
    expect(transforms()).toEqual([
      "",
      "translateY(80px)",
      "translateY(-40px)",
      "translateY(-40px)",
    ]);
    expect(rows()[1]?.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });

    key(2, press);
    show([1, 3, 4, 2]);
    expect(onReorder.mock.calls).toEqual([[[1, 3, 4, 2]]]);
    expect(order()).toEqual(titlesOf(1, 3, 4, 2));
    expect(transforms()).toEqual(["", "", "", ""]);
    expect(handle(2).getAttribute("aria-pressed")).toBe("false");
    expect(document.activeElement).toBe(handle(2));
  });

  type Shown = ReturnType<typeof renderList>;
  const liftAndMove = () => {
    act(() => handle(2).focus());
    key(2, " ");
    key(2, "ArrowDown");
  };
  const drag = () => {
    pointer("Down", 2, 60);
    pointer("Move", 2, 100);
  };

  it.each([
    { how: "Escape", lift: liftAndMove, end: () => key(2, "Escape") },
    {
      how: "a drop in the same place",
      lift: liftAndMove,
      end: () => {
        key(2, "ArrowUp");
        key(2, " ");
      },
    },
    { how: "the focus leaving", lift: liftAndMove, end: () => act(() => handle(2).blur()) },
    { how: "the browser taking the touch", lift: drag, end: () => pointer("Cancel", 2, 100) },
    { how: "Escape during a drag", lift: drag, end: () => key(2, "Escape") },
    {
      how: "the handle losing the pointer",
      lift: drag,
      end: () => fireEvent.lostPointerCapture(handle(2), { pointerId: 1 }),
    },
    {
      how: "a release that the page never heard of",
      lift: drag,
      end: () => pointer("Move", 2, 140, { buttons: 0 }),
    },
  ])("puts the row back and gives no order after $how", ({ lift, end }) => {
    const { onReorder } = renderList();
    lift();
    expect(heard()).toBe(`${titles[2]}, 3 of 4`);
    end();

    expect(heard()).toBe(`${titles[2]}, 2 of 4`);
    expect(handle(2).getAttribute("aria-pressed")).toBe("false");
    expect(order()).toEqual(titlesOf(1, 2, 3, 4));
    expect(transforms()).toEqual(["", "", "", ""]);
    pointer("Up", 2, 100);
    expect(onReorder).not.toHaveBeenCalled();
  });

  it.each([
    { what: "one fewer", lift: liftAndMove, next: [1, 2, 3] },
    { what: "another order", lift: drag, next: [4, 1, 2, 3] },
  ])("lets go of the row when the list comes with $what", ({ lift, next }) => {
    const { onReorder, show }: Shown = renderList();
    lift();
    show(next);

    expect(handle(2).getAttribute("aria-pressed")).toBe("false");
    expect(order()).toEqual(titlesOf(...next));
    expect(transforms()).toEqual(next.map(() => ""));
    pointer("Up", 2, 100);
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("shows a pending row last with no handle, and moves no row while it is there", () => {
    const onReorder = vi.fn();
    const list = (saving?: string) => (
      <SortableList
        items={itemsOf([1, 2, 3])}
        onReorder={onReorder}
        pending={saving ? { title: saving } : undefined}
      />
    );
    const { rerender } = render(list());
    liftAndMove();

    rerender(list(titles[4]));
    expect(order()).toEqual(titlesOf(1, 2, 3, 4));
    expect(transforms()).toEqual(["", "", "", ""]);
    expect(rows()[3]?.querySelector("button")).toBeNull();
    expect([1, 2, 3].map((id) => handle(id).hasAttribute("disabled"))).toEqual([true, true, true]);

    rerender(list());
    expect(handle(2).hasAttribute("disabled")).toBe(false);
    expect(handle(2).getAttribute("aria-pressed")).toBe("false");
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("holds a dropped order for 250 ms while the caller still has the old one", () => {
    const { show } = renderList();
    liftAndMove();
    key(2, " ");
    act(() => vi.advanceTimersByTime(249));
    show([1, 2, 3, 4]);
    expect(order()).toEqual(titlesOf(1, 3, 2, 4));

    act(() => vi.advanceTimersByTime(1));
    expect(order()).toEqual(titlesOf(1, 2, 3, 4));
  });

  it("goes back at once when the caller had the new order and takes it back", () => {
    const { show } = renderList();
    liftAndMove();
    key(2, " ");
    show([1, 3, 2, 4]);
    show([1, 2, 3, 4]);
    expect(order()).toEqual(titlesOf(1, 2, 3, 4));
  });
});
