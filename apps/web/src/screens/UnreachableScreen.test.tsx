import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { getJson, sendJson } from "../api/http.ts";
import { renderApp } from "../test/renderApp.tsx";
import { LOOK_AGAIN_MS } from "./UnreachableScreen.tsx";

const noAnswer = new TypeError("Failed to fetch");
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
/** What the Today screen and a look for the server ask for, while the server is there. */
const on = {
  "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
  "/api/tasks": [task],
  "/api/deliverables": [],
  "/api/settings": [],
  "/api/goals": [],
  // No snapshot of the week.
  "/api/snapshots/weekly/2027-03-08": 404,
};
/** The same, while it isn't. */
const off = {
  "/api/health": noAnswer,
  "/api/tasks": noAnswer,
  "/api/deliverables": noAnswer,
  "/api/settings": noAnswer,
  "/api/goals": noAnswer,
  "/api/snapshots/weekly/2027-03-08": noAnswer,
};
const anything = { parse: (data: unknown) => data };
const unreachable = "Can't reach the Mac Studio";

/** Whether the text is on the page and not inside something hidden. */
function showing(text: string): boolean {
  const element = screen.queryByText(text);
  return element !== null && element.closest("[hidden]") === null;
}

/** A time on a made-up day, on the app's clock. */
const at = (hours: number, minutes: number) => new Date(2027, 2, 10, hours, minutes);

describe("when the server can't be reached", () => {
  it("shows the brand, the message, a way to try again and the time, and nothing else", async () => {
    renderApp({ path: "/", now: at(9, 41), answers: { ...off } });

    await screen.findByRole("heading", { level: 1, name: unreachable });
    const main = screen.getByRole("main");
    expect(main.textContent).toBe(
      [
        "Enzo",
        unreachable,
        "Enzo's data lives there, so nothing is shown until it connects. Away from home, check that the private network is on.",
        "Try again",
        "Last tried 09:41",
      ].join(""),
    );
    expect(main.querySelector("svg.lucide-wifi-off")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Try again" }).classList).toContain("bg-primary");
  });

  it("says when it last tried, by the button and by itself", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let clock = at(9, 41);
      renderApp({ path: "/", now: () => clock, answers: { ...off } });
      await screen.findByText("Last tried 09:41");

      clock = at(14, 5);
      await act(async () => {});
      expect(screen.getByText("Last tried 09:41")).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(await screen.findByText("Last tried 14:05")).toBeTruthy();

      clock = at(0, 7);
      await act(() => vi.advanceTimersByTimeAsync(LOOK_AGAIN_MS));
      expect(await screen.findByText("Last tried 00:07")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts a try that reached the server but left something else unanswered", async () => {
    let clock = at(9, 41);
    const { queryClient } = renderApp({
      path: "/",
      now: () => clock,
      answers: { ...on, "/api/backups": noAnswer },
    });
    await waitFor(() => expect(showing("0 of 1 done")).toBe(true));
    const backups = new QueryObserver(queryClient, {
      queryKey: ["backups"],
      queryFn: () => getJson("/api/backups", anything),
    });
    const stopWatching = backups.subscribe(() => {});
    await screen.findByText("Last tried 09:41");

    clock = at(14, 5);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Last tried 14:05")).toBeTruthy();
    stopWatching();
  });

  it("says so on the first load, and opens the screen once the server is back", async () => {
    const { server } = renderApp({ path: "/", answers: { ...off } });

    expect(await screen.findByText(unreachable)).toBeTruthy();

    Object.assign(server.answers, on);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(showing("0 of 1 done")).toBe(true));
    expect(screen.queryByText(unreachable)).toBeNull();
  });

  it("stays up when trying again still gets no answer", async () => {
    const { server, connection } = renderApp({ path: "/", answers: { ...off } });

    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

    // Only trying again asks for this. The screen itself doesn't.
    await waitFor(() => expect(server.requests.map((r) => r.path)).toContain("/api/health"));
    await act(async () => {});
    expect(connection.isReachable()).toBe(false);
    expect(screen.getByText(unreachable)).toBeTruthy();
  });

  it("hides old data when the server goes away", async () => {
    const { server, queryClient } = renderApp({ path: "/", answers: { ...on } });
    await waitFor(() => expect(showing("0 of 1 done")).toBe(true));

    Object.assign(server.answers, off);
    await act(() => queryClient.invalidateQueries());

    expect(await screen.findByText(unreachable)).toBeTruthy();
    expect(showing("0 of 1 done")).toBe(false);
  });

  it("shows fresh data after the server comes back, not what it held before", async () => {
    const { server, queryClient } = renderApp({ path: "/", answers: { ...on } });
    await waitFor(() => expect(showing("0 of 1 done")).toBe(true));
    Object.assign(server.answers, off);
    await act(() => queryClient.invalidateQueries());
    await screen.findByText(unreachable);

    Object.assign(server.answers, on, { "/api/tasks": [{ ...task, doneOn: "2027-03-10" }] });
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(showing("1 of 1 done")).toBe(true));
    expect(screen.queryByText("0 of 1 done")).toBeNull();
  });

  it("stays up while something on the screen still gets no answer", async () => {
    const { server, queryClient, connection } = renderApp({
      path: "/",
      answers: { ...on, "/api/backups": noAnswer },
    });
    await waitFor(() => expect(showing("0 of 1 done")).toBe(true));
    // Something a screen is watching, as a hook would.
    const backups = new QueryObserver(queryClient, {
      queryKey: ["backups"],
      queryFn: () => getJson("/api/backups", anything),
    });
    const stopWatching = backups.subscribe(() => {});
    await screen.findByText(unreachable);

    // Health answers, but the backups still don't.
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(server.requests.filter((r) => r.path === "/api/backups")).toHaveLength(2),
    );
    await act(async () => {});
    expect(connection.isReachable()).toBe(false);

    server.answers["/api/backups"] = { lastBackupAt: null };
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(showing("0 of 1 done")).toBe(true));

    stopWatching();
  });

  it("treats a failed write the same way", async () => {
    const { queryClient, connection } = renderApp({
      path: "/",
      answers: { ...on, "POST /api/goals": noAnswer },
    });
    await waitFor(() => expect(showing("0 of 1 done")).toBe(true));

    const write = new MutationObserver(queryClient, {
      mutationFn: () => sendJson("/api/goals", anything, { method: "POST", body: {} }),
    });
    await act(() => write.mutate().catch(() => {}));

    expect(connection.isReachable()).toBe(false);
    expect(await screen.findByText(unreachable)).toBeTruthy();
    // The screen is hidden, not thrown away, so what it held is still there.
    expect(screen.queryByText("0 of 1 done")).not.toBeNull();
  });

  it("opens the screen when the server answers with an error, since that is an answer", async () => {
    const { server } = renderApp({ path: "/", answers: { ...off } });
    await screen.findByText(unreachable);

    const broken = new Response(null, { status: 500 });
    Object.assign(server.answers, on, { "/api/health": broken, "/api/tasks": broken });
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(showing("Something went wrong")).toBe(true));
    expect(screen.queryByText(unreachable)).toBeNull();
  });

  it("looks for the server by itself", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { server } = renderApp({ path: "/", answers: { ...off } });
      await screen.findByText(unreachable);

      Object.assign(server.answers, on);
      await act(() => vi.advanceTimersByTimeAsync(LOOK_AGAIN_MS));

      await waitFor(() => expect(showing("0 of 1 done")).toBe(true));
    } finally {
      vi.useRealTimers();
    }
  });
});
