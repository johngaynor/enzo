import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderApp } from "../test/renderApp.tsx";
import { LOOK_AGAIN_MS } from "./UnreachableScreen.tsx";

const health = { ok: true, today: "2027-03-10", todayIsOpen: true };
const noAnswer = new TypeError("Failed to fetch");

describe("when the server can't be reached", () => {
  it("says so on the first load, and opens the screen once the server is back", async () => {
    const { server } = renderApp({ path: "/", answers: { "/api/health": noAnswer } });

    expect(await screen.findByText("Can't reach Enzo's server")).toBeTruthy();

    server.answers["/api/health"] = health;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Today is 2027-03-10.")).toBeTruthy();
  });

  it("stays up when trying again still gets no answer", async () => {
    const { server } = renderApp({ path: "/", answers: { "/api/health": noAnswer } });

    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

    await waitFor(() => expect(server.requests).toHaveLength(2));
    expect(screen.getByText("Can't reach Enzo's server")).toBeTruthy();
  });

  it("takes old data off the screen when the server goes away", async () => {
    const { server, queryClient } = renderApp({ path: "/", answers: { "/api/health": health } });
    expect(await screen.findByText("Today is 2027-03-10.")).toBeTruthy();

    server.answers["/api/health"] = noAnswer;
    await act(() => queryClient.invalidateQueries());

    expect(await screen.findByText("Can't reach Enzo's server")).toBeTruthy();
    expect(screen.queryByText("Today is 2027-03-10.")).toBeNull();
  });

  it("shows fresh data after the server comes back, not what it held before", async () => {
    const { server, queryClient } = renderApp({ path: "/", answers: { "/api/health": health } });
    expect(await screen.findByText("Today is 2027-03-10.")).toBeTruthy();
    server.answers["/api/health"] = noAnswer;
    await act(() => queryClient.invalidateQueries());
    await screen.findByText("Can't reach Enzo's server");

    server.answers["/api/health"] = { ...health, today: "2027-03-11" };
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Today is 2027-03-11.")).toBeTruthy();
    expect(screen.queryByText("Today is 2027-03-10.")).toBeNull();
  });

  it("looks for the server by itself", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { server } = renderApp({ path: "/", answers: { "/api/health": noAnswer } });
      await screen.findByText("Can't reach Enzo's server");

      server.answers["/api/health"] = health;
      await act(() => vi.advanceTimersByTimeAsync(LOOK_AGAIN_MS));

      expect(await screen.findByText("Today is 2027-03-10.")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});
