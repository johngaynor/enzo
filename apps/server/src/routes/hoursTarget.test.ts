import { ApiErrorSchema } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { hoursTargets } from "../db/schema.ts";
import { buildTestApp } from "../testApp.ts";

const ROUTE = "/api/hours-target";

// March 1 and March 8, 2027 are Mondays.
const WEDNESDAY = new Date(2027, 2, 10, 9, 0);
const FRIDAY = new Date(2027, 2, 12, 17, 0);
const LAST_WEEK = { id: 1, hoursPerWeek: 40, appliesFrom: "2027-03-01" };

describe("GET /api/hours-target", () => {
  it("answers every saved target, also a cleared one, by the day it applies from", async () => {
    const { app, db } = await buildTestApp({ now: () => WEDNESDAY });
    const cleared = { id: 2, hoursPerWeek: null, appliesFrom: "2027-03-08" };
    const oldest = { id: 3, hoursPerWeek: 37.5, appliesFrom: "2026-12-28" };
    db.insert(hoursTargets).values([LAST_WEEK, cleared, oldest]).run();
    const response = await app.inject({ method: "GET", url: ROUTE });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([oldest, LAST_WEEK, cleared]);
    await app.close();
  });
});

describe("PUT /api/hours-target", () => {
  it("saves one target a week, from its Monday on, and keeps those of earlier weeks", async () => {
    let now = WEDNESDAY;
    const { app, db } = await buildTestApp({ now: () => now });
    db.insert(hoursTargets).values(LAST_WEEK).run();
    const first = await app.inject({ method: "PUT", url: ROUTE, payload: { hoursPerWeek: 32 } });
    const saved = { id: 2, hoursPerWeek: 32, appliesFrom: "2027-03-08" };

    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual(saved);
    expect(db.select().from(hoursTargets).all()).toEqual([LAST_WEEK, saved]);

    now = FRIDAY;
    const second = await app.inject({ method: "PUT", url: ROUTE, payload: { hoursPerWeek: 30.5 } });
    const replaced = { ...saved, hoursPerWeek: 30.5 };

    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(replaced);
    expect(db.select().from(hoursTargets).all()).toEqual([LAST_WEEK, replaced]);
    await app.close();
  });

  it.each([
    ["a change", 32],
    ["clearing it", null],
  ])("counts %s from this week on, and leaves the week before", async (_what, hoursPerWeek) => {
    const { app, db } = await buildTestApp({ now: () => WEDNESDAY });
    db.insert(hoursTargets).values(LAST_WEEK).run();
    const response = await app.inject({ method: "PUT", url: ROUTE, payload: { hoursPerWeek } });
    const targetOn = async (day: string) => {
      const week = await app.inject({ method: "GET", url: `/api/work-sessions/week/${day}` });
      return week.json().hoursTarget;
    };

    expect(response.statusCode).toBe(200);
    expect(await targetOn("2027-03-07")).toBe(40);
    expect(await targetOn("2027-03-08")).toBe(hoursPerWeek);
    expect(await targetOn("2027-03-17")).toBe(hoursPerWeek);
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
      create trigger made_up_refusal after insert on hours_targets
      begin insert into made_up_children values (1); end;
    `);
    const response = await app.inject({ method: "PUT", url: ROUTE, payload: { hoursPerWeek: 32 } });

    expect(response.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("internal");
    expect(db.select().from(hoursTargets).all()).toEqual([]);
    await app.close();
  });

  it.each([
    ["0 hours", { hoursPerWeek: 0 }],
    ["hours below 0", { hoursPerWeek: -1 }],
    ["more hours than a week has", { hoursPerWeek: 168.5 }],
    ["no hours", {}],
  ])("refuses %s, and saves nothing", async (_what, payload) => {
    const { app, db } = await buildTestApp({ now: () => WEDNESDAY });
    const saved = { id: 1, hoursPerWeek: 36, appliesFrom: "2027-03-08" };
    db.insert(hoursTargets).values(saved).run();
    const response = await app.inject({ method: "PUT", url: ROUTE, payload });

    expect(response.statusCode).toBe(400);
    const error = ApiErrorSchema.parse(response.json());
    expect(error.code).toBe("invalid_input");
    expect(error.issues?.map((issue) => issue.path)).toEqual(["/hoursPerWeek"]);
    expect(db.select().from(hoursTargets).all()).toEqual([saved]);
    await app.close();
  });
});
