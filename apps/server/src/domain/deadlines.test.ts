import type { Day } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { groupDeadlines } from "./deadlines.ts";

const due = (dueDate: Day, title = dueDate) => ({
  title,
  startDate: "2026-12-01",
  dueDate,
  finishedOn: null,
});

/** The titles in each group, where a title is the due date unless the test gives another. */
function titlesOf(deliverables: ReturnType<typeof due>[], now: Date) {
  const { overdue, thisWeek, later, next } = groupDeadlines(deliverables, now);
  const titles = (group: readonly { title: string }[]) => group.map(({ title }) => title);
  return {
    overdue: titles(overdue),
    thisWeek: titles(thisWeek),
    later: titles(later),
    next: next?.title ?? null,
  };
}

describe("groupDeadlines", () => {
  it.each([
    {
      what: "a Monday, whose week has all seven days ahead",
      now: new Date(2027, 2, 8, 0, 0),
      days: ["2027-03-15", "2027-03-14", "2027-03-07"],
      groups: { overdue: ["2027-03-07"], thisWeek: ["2027-03-14"], later: ["2027-03-15"] },
      next: "2027-03-14",
    },
    {
      what: "a Sunday, whose week ends with it",
      now: new Date(2027, 2, 14, 23, 59),
      days: ["2027-03-15", "2027-03-14", "2027-03-13"],
      groups: { overdue: ["2027-03-13"], thisWeek: ["2027-03-14"], later: ["2027-03-15"] },
      next: "2027-03-14",
    },
    {
      what: "a week that crosses into a new year",
      now: new Date(2026, 11, 30, 9, 0),
      days: ["2027-01-04", "2027-01-03", "2026-12-29"],
      groups: { overdue: ["2026-12-29"], thisWeek: ["2027-01-03"], later: ["2027-01-04"] },
      next: "2027-01-03",
    },
    {
      what: "a deadline today, which isn't overdue",
      now: new Date(2027, 2, 10, 23, 59),
      days: ["2027-03-12", "2027-03-10"],
      groups: { overdue: [], thisWeek: ["2027-03-10", "2027-03-12"], later: [] },
      next: "2027-03-10",
    },
    {
      what: "a deadline yesterday, which is never the next one",
      now: new Date(2027, 2, 10, 0, 0),
      days: ["2027-03-09", "2027-04-16"],
      groups: { overdue: ["2027-03-09"], thisWeek: [], later: ["2027-04-16"] },
      next: "2027-04-16",
    },
    {
      what: "nothing but what is overdue, earliest first",
      now: new Date(2027, 2, 10, 9, 0),
      days: ["2027-03-09", "2027-03-01"],
      groups: { overdue: ["2027-03-01", "2027-03-09"], thisWeek: [], later: [] },
      next: null,
    },
  ])("groups by due date on $what", ({ now, days, groups, next }) => {
    expect(
      titlesOf(
        days.map((day) => due(day)),
        now,
      ),
    ).toEqual({ ...groups, next });
  });

  it("keeps the order it was given for those due on the same day", () => {
    const deliverables = [due("2027-03-12", "Tile"), due("2027-03-12", "Paint")];

    expect(titlesOf(deliverables, new Date(2027, 2, 10, 9, 0))).toMatchObject({
      thisWeek: ["Tile", "Paint"],
      next: "Tile",
    });
  });
});
