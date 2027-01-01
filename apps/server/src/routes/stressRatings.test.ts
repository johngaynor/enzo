import { ApiErrorSchema } from "@enzo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stressRatings } from "../db/schema.ts";
import { buildTestApp, TEST_NOW } from "../testApp.ts";

const ROUTE = "/api/stress-ratings";

describe("POST /api/stress-ratings", () => {
  it.each([
    ["a note with spaces around it", { level: 1, note: "  A quiet day " }, "A quiet day"],
    ["no note", { level: 5 }, null],
    ["a null note", { level: 2, note: null }, null],
    ["a note of only spaces", { level: 3, note: "   " }, null],
    ["a time of its own", { level: 4, ratedAt: "2027-03-01T09:00:00.000Z" }, null],
  ])("saves a rating with %s at the server's time", async (_what, payload, note) => {
    let now = TEST_NOW;
    const { app, db } = await buildTestApp({ now: () => now });
    now = new Date(2027, 2, 10, 14, 20);
    const response = await app.inject({ method: "POST", url: ROUTE, payload });
    const saved = { id: 1, level: payload.level, ratedAt: now.toISOString(), note };

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(saved);
    expect(db.select().from(stressRatings).all()).toEqual([saved]);
    await app.close();
  });

  it("answers 500 when the database takes the row but can't commit it", async () => {
    const { app, db } = await buildTestApp();
    // A deferred reference to a missing row is refused only at the commit, as a full disk can be.
    db.$client.exec(`
      create table made_up_parents (id integer primary key);
      create table made_up_children (
        parent_id integer references made_up_parents (id) deferrable initially deferred
      );
      create trigger made_up_refusal after insert on stress_ratings
      begin insert into made_up_children values (1); end;
    `);
    const response = await app.inject({ method: "POST", url: ROUTE, payload: { level: 4 } });

    expect(response.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("internal");
    expect(db.select().from(stressRatings).all()).toEqual([]);
    await app.close();
  });
});

describe("GET /api/stress-ratings", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "Pacific/Auckland");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // April 4, 2027 has 25 hours in Auckland, which goes from 13 hours ahead to 12.
  const at = (local: string) => new Date(local).toISOString();
  const FIRST = { id: 4, level: 2, ratedAt: at("2027-04-04T00:00:00.000+13:00"), note: null };
  const LAST = { id: 1, level: 5, ratedAt: at("2027-04-04T23:59:59.999+12:00"), note: "Tired" };
  const NOON = { id: 2, level: 3, ratedAt: at("2027-04-04T12:00:00.000+12:00"), note: null };
  const ALSO_NOON = { ...NOON, id: 5, level: 4, note: "No lunch" };
  const DAY_BEFORE = { ...NOON, id: 3, ratedAt: at("2027-04-03T23:59:59.999+13:00") };
  const DAY_AFTER = { ...NOON, id: 6, ratedAt: at("2027-04-05T00:00:00.000+12:00") };

  it.each([
    ["a day's ratings, newest first", "2027-04-04", [LAST, ALSO_NOON, NOON, FIRST]],
    ["an empty list for a day with none", "2027-04-06", []],
  ])("gives %s", async (_what, day, ratings) => {
    const { app, db } = await buildTestApp();
    db.insert(stressRatings).values([LAST, NOON, DAY_BEFORE, FIRST, ALSO_NOON, DAY_AFTER]).run();
    const response = await app.inject({ method: "GET", url: `${ROUTE}?day=${day}` });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(ratings);
    await app.close();
  });
});

describe("bad input", () => {
  it.each([
    ["no level", "POST", "", {}, "/level"],
    ["a level below 1", "POST", "", { level: 0 }, "/level"],
    ["a level above 5", "POST", "", { level: 6 }, "/level"],
    ["a level that isn't whole", "POST", "", { level: 2.5 }, "/level"],
    ["a level sent as text", "POST", "", { level: "4" }, "/level"],
    ["no day", "GET", "", undefined, "/day"],
    ["a day that isn't real", "GET", "?day=2027-02-31", undefined, "/day"],
  ] as const)("is refused with 400: %s", async (_what, method, query, payload, path) => {
    const { app, db } = await buildTestApp();
    const response = await app.inject({ method, url: `${ROUTE}${query}`, payload });

    expect(response.statusCode).toBe(400);
    const body = ApiErrorSchema.parse(response.json());
    expect(body.code).toBe("invalid_input");
    expect(body.issues?.map((issue) => issue.path)).toEqual([path]);
    expect(db.select().from(stressRatings).all()).toEqual([]);
    await app.close();
  });
});
