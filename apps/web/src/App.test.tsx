import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderWholeApp } from "./test/renderApp.tsx";

const task = {
  id: 1,
  title: "Run 6 miles",
  day: "2027-03-10",
  deliverableId: null,
  doneOn: null,
  position: 0,
  carryOverCount: 0,
  movedFrom: null,
};
/** What Today asks for. */
const answers = {
  "/api/tasks": [task],
  "/api/deliverables": [],
  "/api/settings": [],
  "/api/goals": [],
};

const opening = () => screen.queryByText("Opening Enzo");

/** Whether the page under the opening is out of reach of the keyboard and a screen reader. */
const pageIsInert = () => screen.getByRole("main").closest("[inert]") !== null;

/** jsdom has no `animation` style, so React listens for the prefixed name. */
function endRev() {
  const core = document.querySelector('[data-slot="opening-screen"] circle');
  fireEvent(core as Element, new Event("webkitAnimationEnd", { bubbles: true }));
}

describe("the opening", () => {
  it("stays once the rev has ended, until the first screen has its data", async () => {
    let answer = (_tasks: unknown) => {};
    const tasks = new Promise((resolve) => {
      answer = resolve;
    });
    renderWholeApp({ answers: { ...answers, "/api/tasks": () => tasks } });
    expect(opening()).not.toBeNull();

    endRev();
    // The screen under it has waited long enough to say so.
    await screen.findByText("Loading…");
    expect(opening()).not.toBeNull();
    expect(pageIsInert()).toBe(true);

    answer([task]);
    await waitFor(() => expect(opening()).toBeNull());
    expect(screen.getByText("0 of 1 done")).toBeTruthy();
    expect(screen.queryByText("Loading…")).toBeNull();
    expect(pageIsInert()).toBe(false);
  });

  it("stays once the first screen has loaded, until the rev has ended, and never comes back", async () => {
    const { router } = renderWholeApp({
      answers: { ...answers, "/api/goals": () => new Promise(() => {}) },
    });
    expect(opening()).not.toBeNull();

    await screen.findByText("0 of 1 done");
    await waitFor(() => expect(router.state.status).toBe("idle"));
    expect(opening()).not.toBeNull();
    expect(pageIsInert()).toBe(true);

    endRev();
    expect(opening()).toBeNull();
    expect(pageIsInert()).toBe(false);

    const [goals] = screen.getAllByRole("link", { name: "Goals" });
    await userEvent.click(goals as HTMLElement);
    await screen.findByText("Loading…");
    expect(opening()).toBeNull();
    expect(pageIsInert()).toBe(false);
  });

  it.each([
    {
      name: "the unreachable screen",
      path: "/",
      tasks: new TypeError("Failed to fetch"),
      title: "Can't reach the Mac Studio",
    },
    {
      name: "the error screen",
      path: "/",
      tasks: Response.json({ error: "Broken", code: "internal" }, { status: 500 }),
      title: "Something went wrong",
    },
    { name: "the not found screen", path: "/nowhere", tasks: [], title: "Not found" },
  ])("goes too when the first load fails, and $name is there", async ({ path, tasks, title }) => {
    renderWholeApp({ path, answers: { ...answers, "/api/tasks": tasks } });
    expect(opening()).not.toBeNull();

    endRev();
    await waitFor(() => expect(opening()).toBeNull());

    const heading = await screen.findByRole("heading", { level: 1, name: title });
    expect(heading.closest("[inert]")).toBeNull();
  });
});
