import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { chatStatuses } from "../test/chatStatus.ts";
import { renderApp } from "../test/renderApp.tsx";

const answers = {
  "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
  "/api/settings": [],
  "/api/goals": [],
  "/api/goals/12": {
    id: 12,
    title: "Run a half marathon",
    why: null,
    targetDate: "2027-03-28",
    droppedAt: null,
    achievedOn: null,
    status: "active",
    progress: { finished: 0, total: 0 },
    pace: null,
    deliverables: [],
    dateChanges: [],
  },
  "/api/tasks": [],
  "/api/deliverables": [],
  "/api/deliverables/34": {
    id: 34,
    goalId: 12,
    title: "Complete a 10-mile run",
    startDate: "2027-01-04",
    dueDate: "2027-02-14",
    finishedOn: null,
    notes: null,
    state: "overdue",
    dueAfterGoalTarget: false,
    movedFrom: null,
    dateChanges: [],
    tasks: [],
  },
  "/api/days/2027-03-09": { day: "2027-03-09", isOpen: true, tasks: [] },
  "/api/work-sessions": [],
  "/api/stress-ratings": [],
  "/api/backups": { lastBackupAt: null },
  "/api/chat/status": chatStatuses.missing,
  "/api/conversations": [],
  "/api/conversations/7": { id: 7, startedAt: "2027-03-10T08:00:00.000Z", messages: [] },
};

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

describe("an address with nothing to show", () => {
  it.each(["/goals/abc", "/deliverables/abc", "/chat/abc", "/chat/99", "/nowhere"])(
    "shows the not found screen inside the layout at %s",
    async (path) => {
      renderApp({ path, answers });

      const title = await screen.findByRole("heading", { level: 1, name: "Not found" });
      expect(titles()).toEqual(["Not found"]);
      expect(screen.getAllByRole("main")).toHaveLength(1);
      expect(screen.getByRole("main").contains(title)).toBe(true);
    },
  );
});

describe("the navigation", () => {
  it("has every item in the rail, and splits the main and the foot ones on the phone", async () => {
    renderApp({ path: "/yesterday", answers });
    await screen.findByRole("heading", { level: 1 });

    const names = (name: Part) => links(name).map((link) => link.textContent);
    const main = ["Today", "Goals", "Timeline", "Work"];
    expect(names("rail")).toEqual([...main, "Mentals", "Snapshots", "Chat", "Settings"]);
    expect(names("tabBar")).toEqual([...main, "Snapshots"]);
    expect(names("topBar")).toEqual(["Chat", "Settings"]);
  });

  it.each([
    {
      item: "Work",
      setting: "show-work",
      rail: ["Today", "Goals", "Timeline", "Mentals", "Snapshots", "Chat", "Settings"],
      tabBar: ["Today", "Goals", "Timeline", "Snapshots"],
    },
    {
      item: "Mentals",
      setting: "show-mentals",
      rail: ["Today", "Goals", "Timeline", "Work", "Snapshots", "Chat", "Settings"],
      tabBar: ["Today", "Goals", "Timeline", "Work", "Snapshots"],
    },
  ])("has no $item while that is off, also when the settings can't be read again", async (row) => {
    const { server, queryClient } = renderApp({
      path: "/goals",
      answers: { ...answers, "/api/settings": [{ name: row.setting, value: "off" }] },
    });
    await screen.findByRole("heading", { level: 1, name: "Goals" });

    const names = (name: Part) => links(name).map((link) => link.textContent);
    await vi.waitFor(() => expect(names("rail")).toEqual(row.rail));
    expect(names("tabBar")).toEqual(row.tabBar);

    server.answers["/api/settings"] = 500;
    await act(() => queryClient.invalidateQueries());
    expect(names("rail")).toEqual(row.rail);
    expect(names("tabBar")).toEqual(row.tabBar);
  });

  it.each<{ from: Part; item: string; path: string }>([
    { from: "rail", item: "Today", path: "/" },
    { from: "rail", item: "Goals", path: "/goals" },
    { from: "rail", item: "Timeline", path: "/timeline" },
    { from: "rail", item: "Work", path: "/work" },
    { from: "rail", item: "Mentals", path: "/mentals" },
    { from: "rail", item: "Snapshots", path: "/snapshots" },
    { from: "rail", item: "Chat", path: "/chat" },
    { from: "rail", item: "Settings", path: "/settings" },
    { from: "tabBar", item: "Today", path: "/" },
    { from: "tabBar", item: "Goals", path: "/goals" },
    { from: "tabBar", item: "Timeline", path: "/timeline" },
    { from: "tabBar", item: "Work", path: "/work" },
    { from: "tabBar", item: "Snapshots", path: "/snapshots" },
    { from: "topBar", item: "Chat", path: "/chat" },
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
    { path: "/goals/12", title: "Run a half marathon", expected: mainItem("Goals") },
    { path: "/goals/abc", title: "Not found", expected: mainItem("Goals") },
    { path: "/deliverables/34", title: "Complete a 10-mile run", expected: mainItem("Goals") },
    { path: "/deliverables/abc", title: "Not found", expected: mainItem("Goals") },
    { path: "/timeline", title: "Timeline", expected: mainItem("Timeline") },
    { path: "/work", title: "Work", expected: mainItem("Work") },
    {
      path: "/mentals",
      title: "Mentals",
      expected: { rail: ["Mentals"], tabBar: [], topBar: [] },
    },
    { path: "/snapshots", title: "Snapshots", expected: mainItem("Snapshots") },
    {
      path: "/chat",
      title: "Chat",
      expected: { rail: ["Chat"], tabBar: [], topBar: ["Chat"] },
    },
    {
      path: "/chat/7",
      title: "Chat",
      expected: { rail: ["Chat"], tabBar: [], topBar: ["Chat"] },
    },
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

  it("leads to the conversation that was last open, until it is gone", async () => {
    const { router, server, queryClient } = renderApp({
      path: "/chat/7",
      answers: { ...answers },
    });
    const open = async (item: string, title = item) => {
      await userEvent.click(within(part("rail")).getByRole("link", { name: item }));
      await screen.findByRole("heading", { level: 1, name: title });
    };
    await screen.findByRole("heading", { level: 1, name: "Chat" });
    await open("Settings");
    await open("Chat");
    expect(router.state.location.pathname).toBe("/chat/7");

    // As when it was deleted on the other device.
    await open("Settings");
    delete server.answers["/api/conversations/7"];
    await act(() => queryClient.invalidateQueries());
    await open("Chat", "Not found");
    const link = within(part("rail")).getByRole("link", { name: "Chat" });
    expect(link.getAttribute("href")).toBe("/chat");
    await userEvent.click(link);
    await vi.waitFor(() =>
      expect([router.state.location.pathname, ...titles()]).toEqual(["/chat", "Chat"]),
    );
  });

  it("is hidden with the screen once a request gets no answer", async () => {
    const { server, queryClient } = renderApp({ path: "/", answers: { ...answers } });
    await screen.findByRole("heading", { level: 1, name: "Today" });
    expect(part("rail").closest("[hidden]")).toBeNull();

    server.answers["/api/tasks"] = new TypeError("Failed to fetch");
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
