import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/renderApp.tsx";

const health = { ok: true, today: "2027-03-10", todayIsOpen: true };

describe("the error screen", () => {
  it("shows when the server answers with an error, and loads again on request", async () => {
    const failure = Response.json({ error: "Broken", code: "internal" }, { status: 500 });
    const { server } = renderApp({ path: "/", answers: { "/api/health": failure } });

    expect(await screen.findByText("Something went wrong")).toBeTruthy();
    expect(screen.getByText("The server answered 500")).toBeTruthy();

    server.answers["/api/health"] = health;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Today is 2027-03-10.")).toBeTruthy();
  });

  it("shows when an answer has the wrong shape, without blaming the connection or asking twice", async () => {
    const { server } = renderApp({ path: "/", answers: { "/api/health": { ok: true } } });

    expect(await screen.findByText("Something went wrong")).toBeTruthy();
    expect(screen.queryByText("Can't reach Enzo's server")).toBeNull();
    expect(server.requests).toHaveLength(1);
  });
});

describe("the not found screen", () => {
  it("shows for an address with no screen", async () => {
    renderApp({ path: "/nowhere" });

    expect(await screen.findByText("Not found")).toBeTruthy();
  });
});
