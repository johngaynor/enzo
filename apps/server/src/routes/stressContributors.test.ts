import { ApiErrorSchema } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { buildTestApp, TEST_NOW } from "../testApp.ts";

const ROUTE = "/api/stress-contributors";

/** What every new database starts with, by the migration. */
const STARTING = [
  { id: 1, name: "Work" },
  { id: 2, name: "Training" },
  { id: 3, name: "Sleep" },
  { id: 4, name: "Food" },
  { id: 5, name: "Family" },
  { id: 6, name: "Friends" },
  { id: 7, name: "Money" },
  { id: 8, name: "Health" },
];

/** The real app, with what lists the contributors and what reads their rows, also of removed ones. */
async function contributorApp() {
  const { app, db } = await buildTestApp();
  const list = async () => (await app.inject({ method: "GET", url: ROUTE })).json();
  const rows = () =>
    db.$client.prepare("select id, name, removed_at from stress_contributors order by id").all();
  return { app, list, rows };
}

describe("GET /api/stress-contributors", () => {
  it("gives the starting list, in its order", async () => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: ROUTE });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(STARTING);
    await app.close();
  });
});

describe("POST /api/stress-contributors", () => {
  it("adds one, without the spaces around its name", async () => {
    const { app, list } = await contributorApp();
    const payload = { name: "  Commute " };
    const response = await app.inject({ method: "POST", url: ROUTE, payload });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ id: 9, name: "Commute" });
    expect(await list()).toEqual([...STARTING, { id: 9, name: "Commute" }]);
    await app.close();
  });

  it("puts a removed one back in its old place, as it is spelled now", async () => {
    const { app, list, rows } = await contributorApp();
    await app.inject({ method: "DELETE", url: `${ROUTE}/2` });
    const payload = { name: "TRAINING" };
    const response = await app.inject({ method: "POST", url: ROUTE, payload });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ id: 2, name: "TRAINING" });
    expect(await list()).toEqual(
      STARTING.map((one) => (one.id === 2 ? { ...one, ...payload } : one)),
    );
    expect(rows()).toHaveLength(8);
    await app.close();
  });
});

describe("PATCH /api/stress-contributors/:id", () => {
  it.each([
    ["another name", "Exercise"],
    ["its own name in other letters", "training"],
  ])("renames one to %s", async (_what, name) => {
    const { app, list } = await contributorApp();
    const response = await app.inject({ method: "PATCH", url: `${ROUTE}/2`, payload: { name } });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ id: 2, name });
    expect(await list()).toEqual(STARTING.map((one) => (one.id === 2 ? { id: 2, name } : one)));
    await app.close();
  });
});

describe("DELETE /api/stress-contributors/:id", () => {
  it("takes one off the list, and keeps its row with the time", async () => {
    const { app, list, rows } = await contributorApp();
    const response = await app.inject({ method: "DELETE", url: `${ROUTE}/2` });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe("");
    expect(await list()).toEqual(STARTING.filter(({ id }) => id !== 2));
    expect(rows()).toContainEqual({ id: 2, name: "Training", removed_at: TEST_NOW.getTime() });
    await app.close();
  });
});

describe("a taken name", () => {
  const TAKEN = "Another contributor has that name.";

  it.each([
    ["adding it", "POST", "", "Sleep", TAKEN],
    ["adding it in other letters", "POST", "", " sLEEP ", TAKEN],
    ["renaming to it", "PATCH", "/1", "sleep", TAKEN],
    [
      "renaming to that of a removed one",
      "PATCH",
      "/1",
      "training",
      "A removed contributor has that name. Add it again to use it.",
    ],
  ] as const)("is refused with 409: %s", async (_what, method, rest, name, error) => {
    const { app, rows } = await contributorApp();
    await app.inject({ method: "DELETE", url: `${ROUTE}/2` });
    const before = rows();
    const response = await app.inject({ method, url: `${ROUTE}${rest}`, payload: { name } });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error, code: "name_taken" });
    expect(rows()).toEqual(before);
    await app.close();
  });
});

describe("a contributor that isn't on the list", () => {
  it.each([
    ["renaming a missing one", "PATCH", 99, { name: "Exercise" }],
    ["renaming a removed one", "PATCH", 2, { name: "Exercise" }],
    ["removing a missing one", "DELETE", 99, undefined],
    ["removing a removed one", "DELETE", 2, undefined],
  ] as const)("is answered with 404: %s", async (_what, method, id, payload) => {
    const { app, rows } = await contributorApp();
    await app.inject({ method: "DELETE", url: `${ROUTE}/2` });
    const before = rows();
    const response = await app.inject({ method, url: `${ROUTE}/${id}`, payload });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "There is no contributor with that number.",
      code: "not_found",
    });
    expect(rows()).toEqual(before);
    await app.close();
  });
});

describe("bad input", () => {
  it.each([
    ["adding with no name", "POST", "", {}, "/name"],
    ["adding a name of only spaces", "POST", "", { name: "   " }, "/name"],
    ["adding a name that isn't text", "POST", "", { name: 7 }, "/name"],
    ["renaming to no name", "PATCH", "/1", {}, "/name"],
    ["renaming to only spaces", "PATCH", "/1", { name: "   " }, "/name"],
    ["renaming id 0", "PATCH", "/0", { name: "Exercise" }, "/id"],
    ["renaming an id that isn't a number", "PATCH", "/seven", { name: "Exercise" }, "/id"],
    ["removing id 0", "DELETE", "/0", undefined, "/id"],
    ["removing an id that isn't a number", "DELETE", "/seven", undefined, "/id"],
  ] as const)("is refused with 400: %s", async (_what, method, rest, payload, path) => {
    const { app, rows } = await contributorApp();
    const before = rows();
    const response = await app.inject({ method, url: `${ROUTE}${rest}`, payload });

    expect(response.statusCode).toBe(400);
    const body = ApiErrorSchema.parse(response.json());
    expect(body.code).toBe("invalid_input");
    expect(body.issues?.map((issue) => issue.path)).toEqual([path]);
    expect(rows()).toEqual(before);
    await app.close();
  });
});
