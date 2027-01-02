import type { Goal } from "@enzo/shared";

/** Words that say nothing about which goal a name means. */
const WORDS_THAT_DONT_COUNT = new Set(["the", "a", "an", "my", "goal", "goals"]);

/** The words of some text in lower case, without what is neither a letter nor a number. */
function wordsOf(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
}

/**
 * Every goal that a name fits: one whose title has each word of the name that counts, as
 * a whole word and in any order. A name with no word that counts fits none.
 */
export function goalsNamed<G extends Pick<Goal, "title">>(goals: readonly G[], name: string): G[] {
  const wanted = wordsOf(name).filter((word) => !WORDS_THAT_DONT_COUNT.has(word));
  if (wanted.length === 0) {
    return [];
  }
  return goals.filter(({ title }) => {
    const words = new Set(wordsOf(title));
    return wanted.every((word) => words.has(word));
  });
}
