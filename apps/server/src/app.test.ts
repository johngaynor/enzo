import { describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";

describe("GET /api/health", () => {
  it("says the server is up and which day it is", async () => {
    const app = await buildApp({ now: () => new Date(2027, 2, 10, 9, 0) });
    const response = await app.inject({ method: "GET", url: "/api/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true, today: "2027-03-10", todayIsOpen: true });
    await app.close();
  });
});
