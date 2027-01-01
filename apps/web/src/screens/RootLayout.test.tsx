import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/renderApp.tsx";

const answers = { "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true } };
const nothingYet = "Nothing to show here yet.";

// Two navigations share the name "Main", and jsdom shows them both, since it
// knows no widths. So a part is found by its slot.
const slots = {
  rail: "page-layout-rail",
  tabBar: "page-layout-tab-bar",
  topBar: "page-layout-top-bar",
};
type Part = keyof typeof slots;

function part(name: Part): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-slot="${slots[name]}"]`);
  if (!element) {
    throw new Error(`no ${name} on the page`);
  }
  return element;
}

const links = (name: Part) => within(part(name)).getAllByRole("link");

/** The names of the links in a part that are marked as the current page. */
const marked = (name: Part) =>
  links(name)
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);

const titles = () => [...document.querySelectorAll("h1")].map((title) => title.textContent);

describe("the placeholder screens", () => {
  it.each([
    { path: "/", title: "Today", requests: 1 },
    { path: "/yesterday", title: "Yesterday", requests: 0 },
    { path: "/goals", title: "Goals", requests: 0 },
    { path: "/goals/12", title: "Goal", requests: 0 },
    { path: "/deliverables/34", title: "Deliverable", requests: 0 },
    { path: "/timeline", title: "Timeline", requests: 0 },
    { path: "/snapshots", title: "Snapshots", requests: 0 },
    { path: "/settings", title: "Settings", requests: 0 },
  ])("shows $title and an empty state at $path", async ({ path, title, requests }) => {
    const { server } = renderApp({ path, answers });

    await screen.findByRole("heading", { level: 1, name: title });
    expect(titles()).toEqual([title]);
    expect(screen.getByText(nothingYet).closest('[data-slot="empty-state"]')).not.toBeNull();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(server.requests).toHaveLength(requests);
  });

  it.each(["/goals/abc", "/deliverables/abc", "/nowhere"])(
    "shows the not found screen inside the layout at %s",
    async (path) => {
      renderApp({ path, answers });

      const title = await screen.findByRole("heading", { level: 1, name: "Not found" });
      expect(titles()).toEqual(["Not found"]);
      expect(screen.getAllByRole("main")).toHaveLength(1);
      expect(screen.getByRole("main").contains(title)).toBe(true);
      expect(screen.queryByText(nothingYet)).toBeNull();
    },
  );
});

describe("the navigation", () => {
  it("has every main item and Settings in the rail, and splits them on the phone", async () => {
    renderApp({ path: "/yesterday", answers });
    await screen.findByRole("heading", { level: 1 });

    const names = (name: Part) => links(name).map((link) => link.textContent);
    expect(names("rail")).toEqual(["Today", "Goals", "Timeline", "Snapshots", "Settings"]);
    expect(names("tabBar")).toEqual(["Today", "Goals", "Timeline", "Snapshots"]);
    expect(names("topBar")).toEqual(["Settings"]);
  });

  it.each<{ from: Part; item: string; path: string }>([
    { from: "rail", item: "Today", path: "/" },
    { from: "rail", item: "Goals", path: "/goals" },
    { from: "rail", item: "Timeline", path: "/timeline" },
    { from: "rail", item: "Snapshots", path: "/snapshots" },
    { from: "rail", item: "Settings", path: "/settings" },
    { from: "tabBar", item: "Today", path: "/" },
    { from: "tabBar", item: "Goals", path: "/goals" },
    { from: "tabBar", item: "Timeline", path: "/timeline" },
    { from: "tabBar", item: "Snapshots", path: "/snapshots" },
    { from: "topBar", item: "Settings", path: "/settings" },
  ])("opens $path from $item in the $from", async ({ from, item, path }) => {
    // No item goes to Yesterday, so every click is a move.
    const { router } = renderApp({ path: "/yesterday", answers });
    await screen.findByRole("heading", { level: 1, name: "Yesterday" });

    await userEvent.click(within(part(from)).getByRole("link", { name: item }));

    await screen.findByRole("heading", { level: 1, name: item });
    expect(titles()).toEqual([item]);
    expect(router.state.location.pathname).toBe(path);
  });

  const mainItem = (name: string) => ({ rail: [name], tabBar: [name], topBar: [] });

  it.each<{ path: string; title: string; expected: Record<Part, string[]> }>([
    { path: "/", title: "Today", expected: mainItem("Today") },
    { path: "/yesterday", title: "Yesterday", expected: mainItem("Today") },
    { path: "/goals", title: "Goals", expected: mainItem("Goals") },
    { path: "/goals/12", title: "Goal", expected: mainItem("Goals") },
    { path: "/goals/abc", title: "Not found", expected: mainItem("Goals") },
    { path: "/deliverables/34", title: "Deliverable", expected: mainItem("Goals") },
    { path: "/deliverables/abc", title: "Not found", expected: mainItem("Goals") },
    { path: "/timeline", title: "Timeline", expected: mainItem("Timeline") },
    { path: "/snapshots", title: "Snapshots", expected: mainItem("Snapshots") },
    {
      path: "/settings",
      title: "Settings",
      expected: { rail: ["Settings"], tabBar: [], topBar: ["Settings"] },
    },
    { path: "/nowhere", title: "Not found", expected: { rail: [], tabBar: [], topBar: [] } },
    {
      path: "/goals/12/nowhere",
      title: "Not found",
      expected: { rail: [], tabBar: [], topBar: [] },
    },
  ])("marks only the item that $path belongs to", async ({ path, title, expected }) => {
    renderApp({ path, answers });
    await screen.findByRole("heading", { level: 1, name: title });

    expect({ rail: marked("rail"), tabBar: marked("tabBar"), topBar: marked("topBar") }).toEqual(
      expected,
    );
  });

  it("is hidden with the screen once a request gets no answer", async () => {
    const { server, queryClient } = renderApp({ path: "/", answers: { ...answers } });
    await screen.findByRole("heading", { level: 1, name: "Today" });
    expect(part("rail").closest("[hidden]")).toBeNull();

    server.answers["/api/health"] = new TypeError("Failed to fetch");
    await act(() => queryClient.invalidateQueries());

    await screen.findByRole("heading", { level: 1, name: "Can't reach the Mac Studio" });
    for (const name of ["rail", "tabBar", "topBar"] as const) {
      expect(part(name).closest("[hidden]")).not.toBeNull();
    }
    // What is left for John to see and reach is the unreachable screen alone.
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    expect(screen.queryAllByRole("link")).toEqual([]);
  });
});
