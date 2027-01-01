import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { getJson, sendJson } from "../api/http.ts";
import { renderApp } from "../test/renderApp.tsx";
import { LOOK_AGAIN_MS } from "./UnreachableScreen.tsx";

const health = { ok: true, today: "2027-03-10", todayIsOpen: true };
const noAnswer = new TypeError("Failed to fetch");
const anything = { parse: (data: unknown) => data };
const unreachable = "Can't reach Enzo's server";

/** Whether the text is on the page and not inside something hidden. */
function showing(text: string): boolean {
  const element = screen.queryByText(text);
  return element !== null && element.closest("[hidden]") === null;
}

describe("when the server can't be reached", () => {
  it("says so on the first load, and opens the screen once the server is back", async () => {
    const { server } = renderApp({ path: "/", answers: { "/api/health": noAnswer } });

    expect(await screen.findByText(unreachable)).toBeTruthy();

    server.answers["/api/health"] = health;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(showing("Today is 2027-03-10.")).toBe(true));
    expect(screen.queryByText(unreachable)).toBeNull();
  });

  it("stays up when trying again still gets no answer", async () => {
    const { server, connection } = renderApp({ path: "/", answers: { "/api/health": noAnswer } });

    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

    await waitFor(() => expect(server.requests.length).toBeGreaterThanOrEqual(2));
    await act(async () => {});
    expect(connection.isReachable()).toBe(false);
    expect(screen.getByText(unreachable)).toBeTruthy();
  });

  it("hides old data when the server goes away", async () => {
    const { server, queryClient } = renderApp({ path: "/", answers: { "/api/health": health } });
    await waitFor(() => expect(showing("Today is 2027-03-10.")).toBe(true));

    server.answers["/api/health"] = noAnswer;
    await act(() => queryClient.invalidateQueries());

    expect(await screen.findByText(unreachable)).toBeTruthy();
    expect(showing("Today is 2027-03-10.")).toBe(false);
  });

  it("shows fresh data after the server comes back, not what it held before", async () => {
    const { server, queryClient } = renderApp({ path: "/", answers: { "/api/health": health } });
    await waitFor(() => expect(showing("Today is 2027-03-10.")).toBe(true));
    server.answers["/api/health"] = noAnswer;
    await act(() => queryClient.invalidateQueries());
    await screen.findByText(unreachable);

    server.answers["/api/health"] = { ...health, today: "2027-03-11" };
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(showing("Today is 2027-03-11.")).toBe(true));
    expect(screen.queryByText("Today is 2027-03-10.")).toBeNull();
  });

  it("stays up while something on the screen still gets no answer", async () => {
    const { server, queryClient, connection } = renderApp({
      path: "/",
      answers: { "/api/health": health, "/api/goals": noAnswer },
    });
    await waitFor(() => expect(showing("Today is 2027-03-10.")).toBe(true));
    // Something a screen is watching, as a hook would.
    const goals = new QueryObserver(queryClient, {
      queryKey: ["goals"],
      queryFn: () => getJson("/api/goals", anything),
    });
    const stopWatching = goals.subscribe(() => {});
    await screen.findByText(unreachable);

    // Health answers, but goals still doesn't.
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(server.requests.filter((r) => r.path === "/api/goals")).toHaveLength(2),
    );
    await act(async () => {});
    expect(connection.isReachable()).toBe(false);

    server.answers["/api/goals"] = [];
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(showing("Today is 2027-03-10.")).toBe(true));

    stopWatching();
  });

  it("treats a failed write the same way", async () => {
    const { queryClient, connection } = renderApp({
      path: "/",
      answers: { "/api/health": health, "POST /api/goals": noAnswer },
    });
    await waitFor(() => expect(showing("Today is 2027-03-10.")).toBe(true));

    const write = new MutationObserver(queryClient, {
      mutationFn: () => sendJson("/api/goals", anything, { method: "POST", body: {} }),
    });
    await act(() => write.mutate().catch(() => {}));

    expect(connection.isReachable()).toBe(false);
    expect(await screen.findByText(unreachable)).toBeTruthy();
    // The screen is hidden, not thrown away, so what it held is still there.
    expect(screen.queryByText("Today is 2027-03-10.")).not.toBeNull();
  });

  it("opens the screen when the server answers with an error, since that is an answer", async () => {
    const { server } = renderApp({ path: "/", answers: { "/api/health": noAnswer } });
    await screen.findByText(unreachable);

    server.answers["/api/health"] = new Response(null, { status: 500 });
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(showing("Something went wrong")).toBe(true));
    expect(screen.queryByText(unreachable)).toBeNull();
  });

  it("looks for the server by itself", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { server } = renderApp({ path: "/", answers: { "/api/health": noAnswer } });
      await screen.findByText(unreachable);

      server.answers["/api/health"] = health;
      await act(() => vi.advanceTimersByTimeAsync(LOOK_AGAIN_MS));

      await waitFor(() => expect(showing("Today is 2027-03-10.")).toBe(true));
    } finally {
      vi.useRealTimers();
    }
  });
});
