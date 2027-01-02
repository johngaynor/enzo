import { describe, expect, it } from "vitest";
import { onList, refuseTakenName, removedWithName } from "./stressContributors.ts";

const SLEEP = { id: 1, name: "Sleep", removedAt: null };
const EPEE = { id: 2, name: "Épée", removedAt: null };
const COMMUTE = { id: 3, name: "Commute", removedAt: "2027-03-08T09:00:00.000Z" };
const ALL = [SLEEP, EPEE, COMMUTE];

const TAKEN = "Another contributor has that name.";

describe("onList", () => {
  it("leaves out a removed one", () => {
    expect(onList(ALL)).toEqual([SLEEP, EPEE]);
  });
});

describe("removedWithName", () => {
  it.each([
    ["a new name", "Noise", undefined],
    ["a name that only begins like another", "Sleepless", undefined],
    ["the name of a removed one", "Commute", COMMUTE],
    ["that name in other letters", "cOMMUTE", COMMUTE],
  ])("is right for %s", (_what, name, found) => {
    expect(removedWithName(ALL, name)).toEqual(found);
  });

  // The database compares only the letters A to Z without their case.
  it.each(["Sleep", "SLEEP", "épée"])("refuses %s, which is on the list", (name) => {
    expect(() => removedWithName(ALL, name)).toThrow(TAKEN);
  });
});

describe("refuseTakenName", () => {
  it.each(["Noise", "Sleep", "sleep"])("lets Sleep be called %s", (name) => {
    expect(() => refuseTakenName(ALL, SLEEP.id, name)).not.toThrow();
  });

  it.each([
    ["ÉPÉE", TAKEN],
    ["commute", "A removed contributor has that name. Add it again to use it."],
  ])("refuses to call Sleep %s", (name, message) => {
    expect(() => refuseTakenName(ALL, SLEEP.id, name)).toThrow(message);
  });
});
