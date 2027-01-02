import { expect, it } from "vitest";
import { goalsNamed } from "./goalNames.ts";

const GOALS = [
  { title: "Kitchen refit" },
  { title: "Kitchen garden" },
  { title: "Learn the ukulele" },
  { title: "Visit Mum's café" },
];

it.each([
  ["upper case", "KITCHEN REFIT", ["Kitchen refit"]],
  ["words in another order", "refit, kitchen", ["Kitchen refit"]],
  ["words that don't count", "my goal: the Kitchen garden", ["Kitchen garden"]],
  ["letters with accents and a mark inside a word", "mum's café", ["Visit Mum's café"]],
  ["an accent written as a mark of its own", "cafe\u0301", ["Visit Mum's café"]],
  ["a word that two titles have", "kitchen", ["Kitchen refit", "Kitchen garden"]],
  ["a word that is only part of one in a title", "kit", []],
  ["one word that fits and one that doesn't", "kitchen boat", []],
  ["no word that counts, though a title has it", "the goal", []],
  ["no word at all", " ", []],
])("finds the goals that a name fits, given %s", (_what, name, titles) => {
  expect(goalsNamed(GOALS, name).map(({ title }) => title)).toEqual(titles);
});
