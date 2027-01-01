import { describe, expect, it } from "vitest";
import { lengthText, minutesBetween, minutesToday, touchesToday } from "./workTime.ts";

/** A time on Thu 14 Jan, or on another day of that month. */
const at = (hours: number, minutes: number, seconds = 0, date = 14) =>
  new Date(2027, 0, date, hours, minutes, seconds);

describe("minutesBetween", () => {
  it.each([
    { what: "two whole minutes", start: at(13, 5), end: at(14, 42), minutes: 97 },
    { what: "30 seconds over a new one", start: at(13, 5, 40), end: at(13, 6, 10), minutes: 1 },
    { what: "59 seconds of one minute", start: at(13, 5, 0), end: at(13, 5, 59), minutes: 0 },
    { what: "an end before the start", start: at(13, 5), end: at(13, 3), minutes: 0 },
  ])("is $minutes for $what", ({ start, end, minutes }) => {
    expect(minutesBetween(start, end)).toBe(minutes);
  });
});

describe("minutesToday", () => {
  it.each([
    { what: "a finished session", start: at(8, 2, 50), end: at(11, 37, 10), minutes: 215 },
    { what: "a running session", start: at(13, 5), end: null, minutes: 97 },
    { what: "one that ended at night", start: at(22, 10, 0, 13), end: at(1, 30), minutes: 90 },
    { what: "one that runs since yesterday", start: at(22, 10, 0, 13), end: null, minutes: 882 },
  ])("is $minutes for $what", ({ start, end, minutes }) => {
    const session = { startedAt: start.toISOString(), endedAt: end?.toISOString() ?? null };
    expect(minutesToday(session, at(14, 42, 30))).toBe(minutes);
  });
});

describe("touchesToday", () => {
  it.each([
    { what: "one that ended at today's 00:00", start: at(22, 0, 0, 13), end: at(0, 0), on: false },
    { what: "one that ended a minute later", start: at(22, 0, 0, 13), end: at(0, 1), on: true },
    { what: "one with no length at 00:00", start: at(0, 0), end: at(0, 0), on: true },
  ])("is $on for $what", ({ start, end, on }) => {
    const session = { startedAt: start.toISOString(), endedAt: end.toISOString() };
    expect(touchesToday(session, "2027-01-14")).toBe(on);
  });
});

describe("lengthText", () => {
  it.each([
    { minutes: 0, text: "0h 00m" },
    { minutes: 45, text: "0h 45m" },
    { minutes: 65, text: "1h 05m" },
    { minutes: 1570, text: "26h 10m" },
  ])("writes $minutes minutes as $text", ({ minutes, text }) => {
    expect(lengthText(minutes)).toBe(text);
  });
});
