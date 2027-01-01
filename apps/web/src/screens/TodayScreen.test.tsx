import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/renderApp.tsx";

const health = { ok: true, today: "2027-03-10", todayIsOpen: true };

describe("the Today screen", () => {
  it("shows the day the server says it is", async () => {
    const { server } = renderApp({ path: "/", answers: { "/api/health": health } });

    expect(await screen.findByText("Today is 2027-03-10.")).toBeTruthy();
    expect(server.requests).toHaveLength(1);
  });
});
