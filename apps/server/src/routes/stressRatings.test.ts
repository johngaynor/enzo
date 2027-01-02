import { ApiErrorSchema } from "@enzo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stressRatings } from "../db/schema.ts";
import { buildTestApp, TEST_NOW } from "../testApp.ts";

const ROUTE = "/api/stress-ratings";

/** How a rating with no contributors is given. */
const NOBODY = { adding: [], relieving: [] };

// Four of the contributors that every new database starts with.
const WORK = { id: 1, name: "Work" };
const TRAINING = { id: 2, name: "Training" };
const SLEEP = { id: 3, name: "Sleep" };
const FOOD = { id: 4, name: "Food" };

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
    expect(response.json()).toEqual({ ...saved, ...NOBODY });
    expect(db.select().from(stressRatings).all()).toEqual([saved]);
    await app.close();
  });

  it.each([
    [
      "both sides",
      { adding: [3, 1], relieving: [2] },
      { adding: [WORK, SLEEP], relieving: [TRAINING] },
    ],
    ["only what adds", { adding: [1] }, { adding: [WORK], relieving: [] }],
    ["only what relieves", { relieving: [1] }, { adding: [], relieving: [WORK] }],
    ["two empty sides", NOBODY, NOBODY],
  ])("saves a rating with %s, and the day gives it back", async (_what, sides, named) => {
    const { app } = await buildTestApp();
    const payload = { level: 4, ...sides };
    const response = await app.inject({ method: "POST", url: ROUTE, payload });
    const list = await app.inject({ method: "GET", url: `${ROUTE}?day=2027-03-10` });
    const saved = { id: 1, level: 4, ratedAt: TEST_NOW.toISOString(), note: null, ...named };

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(saved);
    expect(list.json()).toEqual([saved]);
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
    expect(response.json()).toEqual(ratings.map((rating) => ({ ...rating, ...NOBODY })));
    await app.close();
  });

  // The ten ratings of the week from March 29 to April 4, 2027, from its first moment to its last.
  const WEEK = [
    { level: 3, ratedAt: at("2027-03-29T00:00:00.000+13:00"), note: null },
    { level: 4, ratedAt: at("2027-03-29T16:00:00.000+13:00"), note: "Two deadlines" },
    { level: 3, ratedAt: at("2027-03-30T10:00:00.000+13:00"), note: null },
    { level: 2, ratedAt: at("2027-03-31T09:00:00.000+13:00"), note: "A quiet morning" },
    { level: 2, ratedAt: at("2027-03-31T17:00:00.000+13:00"), note: null },
    { level: 4, ratedAt: at("2027-04-01T11:00:00.000+13:00"), note: null },
    { level: 3, ratedAt: at("2027-04-01T15:00:00.000+13:00"), note: null },
    { level: 2, ratedAt: at("2027-04-02T12:00:00.000+13:00"), note: null },
    { level: 4, ratedAt: at("2027-04-03T12:00:00.000+13:00"), note: null },
    { level: 3, ratedAt: at("2027-04-04T23:59:59.999+12:00"), note: null },
  ];
  const WEEK_BEFORE = { level: 1, ratedAt: at("2027-03-28T23:59:59.999+13:00"), note: null };
  const WEEK_AFTER = { level: 5, ratedAt: at("2027-04-05T00:00:00.000+12:00"), note: null };
  const TEN = { count: 10, lowest: 2, highest: 4 };
  const NONE = { count: 0, lowest: null, highest: null };

  it.each([
    ["a week by its Monday", "2027-03-29", "2027-03-29", "2027-04-04", TEN],
    ["a week by a day within it", "2027-04-01", "2027-03-29", "2027-04-04", TEN],
    ["a week by its Sunday", "2027-04-04", "2027-03-29", "2027-04-04", TEN],
    ["a past week with no ratings", "2027-03-10", "2027-03-08", "2027-03-14", NONE],
    ["a week to come", "2027-04-20", "2027-04-19", "2027-04-25", NONE],
    ["the first whole week of year 0000", "0000-01-03", "0000-01-03", "0000-01-09", NONE],
    ["the last whole week of year 9999", "9999-12-26", "9999-12-20", "9999-12-26", NONE],
  ])("gives the range and count of %s", async (_what, day, firstDay, lastDay, range) => {
    const now = new Date("2027-04-06T12:00:00.000+12:00");
    const { app, db } = await buildTestApp({ now: () => now });
    db.insert(stressRatings)
      .values([WEEK_BEFORE, ...WEEK, WEEK_AFTER])
      .run();
    const response = await app.inject({ method: "GET", url: `${ROUTE}/week/${day}` });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ firstDay, lastDay, ...range, contributors: [] });
    await app.close();
  });

  it("counts how many of the week's ratings named each contributor on each side", async () => {
    let now = new Date(at("2027-03-28T23:59:59.999+13:00"));
    const { app } = await buildTestApp({ now: () => now });
    const rate = (sides: object) =>
      app.inject({ method: "POST", url: ROUTE, payload: { level: 3, ...sides } });
    // The week before.
    await rate({ adding: [1], relieving: [4] });
    now = new Date(at("2027-03-29T00:00:00.000+13:00"));
    await rate({ adding: [3, 1], relieving: [2] });
    await rate({ adding: [1] });
    now = new Date(at("2027-04-04T23:59:59.999+12:00"));
    await rate({ relieving: [1] });
    await rate({});
    const response = await app.inject({ method: "GET", url: `${ROUTE}/week/2027-03-31` });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ count: 4 });
    expect(response.json().contributors).toEqual([
      { ...WORK, adding: 2, relieving: 1 },
      { ...TRAINING, adding: 0, relieving: 1 },
      { ...SLEEP, adding: 1, relieving: 0 },
    ]);
    await app.close();
  });
});

// March 10 has frozen, and its ratings can still be corrected.
const AFTER_FREEZE = new Date(2027, 2, 11, 12, 1);
const RATED_AT = new Date(2027, 2, 10, 14, 20).toISOString();

describe("PATCH /api/stress-ratings/:id", () => {
  const TIRED = { level: 4, note: "Tired" };
  const NO_NOTE = { level: 4, note: null };

  it.each([
    ["only the level", TIRED, { level: 2 }, { level: 2, note: "Tired" }],
    ["only the level of one with no note", NO_NOTE, { level: 2 }, { level: 2, note: null }],
    [
      "only the note of one with no note",
      NO_NOTE,
      { note: "  A late call " },
      { level: 4, note: "A late call" },
    ],
    ["both", TIRED, { level: 1, note: "Rested" }, { level: 1, note: "Rested" }],
    ["a null note", TIRED, { note: null }, NO_NOTE],
    ["a note of only spaces", TIRED, { note: "   " }, NO_NOTE],
    ["nothing at all", TIRED, {}, TIRED],
    [
      "a time of its own",
      TIRED,
      { level: 2, ratedAt: "2027-03-01T09:00:00.000Z" },
      { level: 2, note: "Tired" },
    ],
  ])("edits a rating with %s, and keeps its time", async (_what, before, payload, after) => {
    const { app, db } = await buildTestApp({ now: () => AFTER_FREEZE });
    const other = { id: 2, level: 3, ratedAt: RATED_AT, note: "No lunch" };
    db.insert(stressRatings)
      .values([{ id: 1, ratedAt: RATED_AT, ...before }, other])
      .run();
    const response = await app.inject({ method: "PATCH", url: `${ROUTE}/1`, payload });
    const edited = { id: 1, ratedAt: RATED_AT, ...after };

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ...edited, ...NOBODY });
    expect(db.select().from(stressRatings).all()).toEqual([edited, other]);
    await app.close();
  });

  it.each([
    ["neither side", { level: 2 }, { adding: [WORK, SLEEP], relieving: [TRAINING] }],
    ["what adds", { adding: [4] }, { adding: [FOOD], relieving: [TRAINING] }],
    ["nothing that adds", { adding: [] }, { adding: [], relieving: [TRAINING] }],
    [
      "what relieves",
      { relieving: [4, 2] },
      { adding: [WORK, SLEEP], relieving: [TRAINING, FOOD] },
    ],
    [
      "the two sides swapped",
      { adding: [2], relieving: [3, 1] },
      { adding: [TRAINING], relieving: [WORK, SLEEP] },
    ],
  ])("edits a rating's contributors with %s, and no other rating's", async (_what, edit, named) => {
    const { app } = await buildTestApp();
    const payload = { level: 4, adding: [1, 3], relieving: [2] };
    await app.inject({ method: "POST", url: ROUTE, payload });
    const other = (await app.inject({ method: "POST", url: ROUTE, payload })).json();
    const response = await app.inject({ method: "PATCH", url: `${ROUTE}/1`, payload: edit });
    const list = await app.inject({ method: "GET", url: `${ROUTE}?day=2027-03-10` });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject(named);
    expect(list.json()).toEqual([other, response.json()]);
    await app.close();
  });
});

/** The app with two ratings, and then Training removed, which only the first one names. */
async function appWithRemoved() {
  const { app, db } = await buildTestApp();
  const first = { level: 4, adding: [1], relieving: [2] };
  await app.inject({ method: "POST", url: ROUTE, payload: first });
  await app.inject({ method: "POST", url: ROUTE, payload: { level: 3 } });
  await app.inject({ method: "DELETE", url: "/api/stress-contributors/2" });
  const day = async () =>
    (await app.inject({ method: "GET", url: `${ROUTE}?day=2027-03-10` })).json();
  return { app, db, day };
}

describe("a removed contributor", () => {
  it("still shows on a rating that named it, on its day and in its week", async () => {
    const { app, day } = await appWithRemoved();
    const week = await app.inject({ method: "GET", url: `${ROUTE}/week/2027-03-10` });

    expect(await day()).toEqual([
      expect.objectContaining({ id: 2, ...NOBODY }),
      expect.objectContaining({ id: 1, adding: [WORK], relieving: [TRAINING] }),
    ]);
    expect(week.json().contributors).toEqual([
      { ...WORK, adding: 1, relieving: 0 },
      { ...TRAINING, adding: 0, relieving: 1 },
    ]);
    await app.close();
  });

  it.each([
    ["only its level", { level: 5 }, { adding: [WORK], relieving: [TRAINING] }],
    [
      "the same side again",
      { relieving: [3, 2] },
      { adding: [WORK], relieving: [TRAINING, SLEEP] },
    ],
    ["the other side", { adding: [2], relieving: [] }, { adding: [TRAINING], relieving: [] }],
  ])("stays on that rating through an edit of %s", async (_what, payload, named) => {
    const { app } = await appWithRemoved();
    const response = await app.inject({ method: "PATCH", url: `${ROUTE}/1`, payload });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject(named);
    await app.close();
  });
});

describe("contributors that don't fit", () => {
  const MISSING = [404, "not_found", "There is no contributor with that number."] as const;
  const REMOVED = [
    409,
    "contributor_removed",
    "That contributor was removed. Add it again to use it.",
  ] as const;
  const BOTH = [
    409,
    "contributor_on_both_sides",
    "A contributor can't be on both sides of a rating",
  ] as const;

  it.each([
    ["a missing one on a new rating", "POST", "", { level: 2, adding: [1, 99] }, MISSING],
    ["a missing one on a saved rating", "PATCH", "/1", { level: 2, relieving: [99] }, MISSING],
    ["one that the saved other side has", "PATCH", "/1", { level: 2, relieving: [1] }, BOTH],
    ["a removed one that the other side has", "PATCH", "/1", { level: 2, adding: [2] }, BOTH],
    ["a removed one on a new rating", "POST", "", { level: 2, relieving: [2] }, REMOVED],
    ["a removed one on another rating", "PATCH", "/2", { level: 2, adding: [2] }, REMOVED],
  ] as const)(
    "are refused, and nothing is saved: %s",
    async (_what, method, rest, payload, [status, code, error]) => {
      const { app, day } = await appWithRemoved();
      const before = await day();
      const response = await app.inject({ method, url: `${ROUTE}${rest}`, payload });

      expect(response.statusCode).toBe(status);
      expect(response.json()).toEqual({ error, code });
      expect(await day()).toEqual(before);
      await app.close();
    },
  );
});

describe("DELETE /api/stress-ratings/:id", () => {
  it("deletes the rating, and leaves the others as they are", async () => {
    const { app, db } = await buildTestApp({ now: () => AFTER_FREEZE });
    const deleted = { id: 1, level: 4, ratedAt: RATED_AT, note: "Tired" };
    const sameDay = { id: 2, level: 3, ratedAt: RATED_AT, note: null };
    const nextDay = { ...sameDay, id: 3, ratedAt: new Date(2027, 2, 11, 9, 0).toISOString() };
    db.insert(stressRatings).values([deleted, sameDay, nextDay]).run();
    const response = await app.inject({ method: "DELETE", url: `${ROUTE}/1` });
    const list = await app.inject({ method: "GET", url: `${ROUTE}?day=2027-03-10` });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe("");
    expect(list.json()).toEqual([{ ...sameDay, ...NOBODY }]);
    expect(db.select().from(stressRatings).all()).toEqual([sameDay, nextDay]);
    await app.close();
  });

  it("deletes the rating's links, and leaves the contributors and the other ratings' links", async () => {
    const { app, db } = await buildTestApp();
    const payload = { level: 4, adding: [1], relieving: [2] };
    await app.inject({ method: "POST", url: ROUTE, payload });
    await app.inject({ method: "POST", url: ROUTE, payload });
    const contributors = async () =>
      (await app.inject({ method: "GET", url: "/api/stress-contributors" })).json();
    const before = await contributors();
    const response = await app.inject({ method: "DELETE", url: `${ROUTE}/1` });

    expect(response.statusCode).toBe(204);
    expect(
      db.$client
        .prepare("select rating_id, contributor_id, side from stress_rating_contributors")
        .all(),
    ).toEqual([
      { rating_id: 2, contributor_id: 1, side: "adding" },
      { rating_id: 2, contributor_id: 2, side: "relieving" },
    ]);
    expect(await contributors()).toEqual(before);
    await app.close();
  });
});

describe("a missing rating", () => {
  it.each([
    ["one to edit", "PATCH", { level: 2 }],
    ["one to delete", "DELETE", undefined],
  ] as const)("is answered with 404: %s", async (_what, method, payload) => {
    const { app, db } = await buildTestApp();
    const saved = { id: 1, level: 4, ratedAt: RATED_AT, note: "Tired" };
    db.insert(stressRatings).values(saved).run();
    const response = await app.inject({ method, url: `${ROUTE}/2`, payload });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "There is no rating with that number.",
      code: "not_found",
    });
    expect(db.select().from(stressRatings).all()).toEqual([saved]);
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
    ["one on both sides", "POST", "", { level: 2, adding: [1], relieving: [2, 1] }, "/relieving"],
    ["one twice on a side", "POST", "", { level: 2, adding: [1, 1] }, "/adding"],
    ["a contributor with id 0", "POST", "", { level: 2, relieving: [0] }, "/relieving/0"],
    ["a side that isn't a list", "POST", "", { level: 2, adding: null }, "/adding"],
    ["an edit to one on both sides", "PATCH", "/1", { adding: [1], relieving: [1] }, "/relieving"],
    ["an edit to one twice on a side", "PATCH", "/1", { relieving: [2, 2] }, "/relieving"],
    ["no day", "GET", "", undefined, "/day"],
    ["a day that isn't real", "GET", "?day=2027-02-31", undefined, "/day"],
    ["a week by text that isn't a day", "GET", "/week/today", undefined, "/day"],
    ["a week by a day that isn't real", "GET", "/week/2027-02-31", undefined, "/day"],
    ["a week that starts before year 0000", "GET", "/week/0000-01-01", undefined, "/day"],
    ["a week that ends after year 9999", "GET", "/week/9999-12-31", undefined, "/day"],
    ["an edit to a level below 1", "PATCH", "/1", { level: 0 }, "/level"],
    ["an edit to a level above 5", "PATCH", "/1", { level: 6 }, "/level"],
    ["an edit to a level that isn't whole", "PATCH", "/1", { level: 2.5 }, "/level"],
    ["an edit to a level sent as text", "PATCH", "/1", { level: "4" }, "/level"],
    ["an edit to no level", "PATCH", "/1", { level: null }, "/level"],
    ["editing id 0", "PATCH", "/0", { level: 2 }, "/id"],
    ["editing a negative id", "PATCH", "/-1", { level: 2 }, "/id"],
    ["editing an id that isn't whole", "PATCH", "/1.5", { level: 2 }, "/id"],
    ["editing an id that isn't a number", "PATCH", "/seven", { level: 2 }, "/id"],
    ["deleting id 0", "DELETE", "/0", undefined, "/id"],
    ["deleting a negative id", "DELETE", "/-1", undefined, "/id"],
    ["deleting an id that isn't whole", "DELETE", "/1.5", undefined, "/id"],
    ["deleting an id that isn't a number", "DELETE", "/seven", undefined, "/id"],
  ] as const)("is refused with 400: %s", async (_what, method, rest, payload, path) => {
    const { app, db } = await buildTestApp();
    const saved = { id: 1, level: 4, ratedAt: RATED_AT, note: "Tired" };
    db.insert(stressRatings).values(saved).run();
    const response = await app.inject({ method, url: `${ROUTE}${rest}`, payload });

    expect(response.statusCode).toBe(400);
    const body = ApiErrorSchema.parse(response.json());
    expect(body.code).toBe("invalid_input");
    expect(body.issues?.map((issue) => issue.path)).toEqual([path]);
    expect(db.select().from(stressRatings).all()).toEqual([saved]);
    await app.close();
  });
});
