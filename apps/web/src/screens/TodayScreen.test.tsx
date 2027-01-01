import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/renderApp.tsx";

const health = { ok: true, today: "2027-03-10", todayIsOpen: true };

describe("the Today screen", () => {
  it("shows the day the server says it is", async () => {
    renderApp({ path: "/", answers: { "/api/health": health } });

    expect(await screen.findByText("Today is 2027-03-10.")).toBeTruthy();
  });

  it("says so when the server answers with an error, and tries again on request", async () => {
    const failure = Response.json({ error: "Broken", code: "internal" }, { status: 500 });
    const { fetchStub } = renderApp({ path: "/", answers: { "/api/health": failure } });

    expect(await screen.findByText("Something went wrong")).toBeTruthy();

    fetchStub.mockImplementation(async () => Response.json(health));
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Today is 2027-03-10.")).toBeTruthy();
  });

  it("says the server can't be reached when there is no answer", async () => {
    const { fetchStub } = renderApp({ path: "/" });
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));
    // The first load already failed with a 404, so ask again.
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Can't reach Enzo's server")).toBeTruthy();
  });
});

describe("an address with no screen", () => {
  it("shows the not found screen", async () => {
    renderApp({ path: "/nowhere" });

    expect(await screen.findByText("Not found")).toBeTruthy();
  });
});
