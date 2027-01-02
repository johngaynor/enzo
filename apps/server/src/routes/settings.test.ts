import { ApiErrorSchema } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import type { Db } from "../db/open.ts";
import { buildTestApp } from "../testApp.ts";

/** The rows that are really saved, without the defaults that a read fills in. */
function savedRows(db: Db): unknown[] {
  return db.$client.prepare("select name, value from settings").all();
}

/** Every setting as it is until John changes it. */
const DEFAULTS = [
  { name: "show-carry-over-count", value: "on" },
  { name: "use-ai", value: "on" },
];

describe("GET /api/settings", () => {
  it("gives the default on a new database, and saves nothing", async () => {
    const { app, db } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: "/api/settings" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(DEFAULTS);
    expect(savedRows(db)).toEqual([]);
    await app.close();
  });
});

describe("PUT /api/settings/:name", () => {
  it.each(["show-carry-over-count", "use-ai"])(
    "saves a value of %s alone, and replaces it later",
    async (name) => {
      const { app } = await buildTestApp();

      for (const value of ["off", "on"]) {
        const setting = { name, value };
        const saved = await app.inject({
          method: "PUT",
          url: `/api/settings/${name}`,
          payload: { value },
        });
        expect(saved.statusCode).toBe(200);
        expect(saved.json()).toEqual(setting);

        const read = await app.inject({ method: "GET", url: "/api/settings" });
        expect(read.statusCode).toBe(200);
        expect(read.json()).toEqual(DEFAULTS.map((each) => (each.name === name ? setting : each)));
      }
      await app.close();
    },
  );

  it.each([
    ["a value that is neither on nor off", "show-carry-over-count", { value: "yes" }, "/value"],
    ["a value that isn't text", "show-carry-over-count", { value: true }, "/value"],
    ["no value", "show-carry-over-count", {}, "/value"],
    ["a name that isn't a setting", "week-starts-on", { value: "on" }, "/name"],
  ])("refuses %s, and saves nothing", async (_what, name, payload, path) => {
    const { app, db } = await buildTestApp();
    const response = await app.inject({ method: "PUT", url: `/api/settings/${name}`, payload });

    expect(response.statusCode).toBe(400);
    const body = ApiErrorSchema.parse(response.json());
    expect(body.code).toBe("invalid_input");
    expect(body.issues?.[0]?.path).toBe(path);
    expect(savedRows(db)).toEqual([]);
    await app.close();
  });
});
