import { expect, it } from "vitest";
import { checkAnswer } from "./check.ts";

it.each<[what: string, answer: string, phrase: string, isSaid: boolean]>([
  ["whatever the case", "The KITCHEN Refit", "Kitchen refit", true],
  ["with curly quotes", "I don’t know", "I don't know", true],
  ["with Markdown around and inside it", "**3** of `5` are _done_", "3 of 5 are done", true],
  ["over a line break and two spaces", "3 of\n  5", "3 of 5", true],
  ["with cannot", "I cannot see that", "can't see", true],
  ["with do not", "I do not know", "I don't know", true],
  ["at the end of a sentence", "In 79.", "79", true],
  ["inside a longer number", "In 179 days", "79", false],
  ["at the start of a longer number", "In 790 days", "79", false],
  ["at the start of a longer word", "12 Marbles", "12 Mar", false],
  ["beside a letter with an accent", "éthree", "three", false],
  ["a second time, after a longer number", "179 or 79", "79", true],
  ["a sign with a number after it", "It cost £500", "£", true],
  ["a sign that means something in a pattern", "It cost $500", "$", true],
])("finds a phrase as whole words: %s", (_what, answer, phrase, isSaid) => {
  const found = checkAnswer(answer, { mustSay: [["never said", phrase]], mustNotSay: [phrase] });

  // A group that is missing is named by its first phrase.
  expect(found).toEqual(
    isSaid ? { missing: [], forbidden: [phrase] } : { missing: ["never said"], forbidden: [] },
  );
});
