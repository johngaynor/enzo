export type AnswerChecks = {
  /** Each group needs one of its phrases in the answer. */
  readonly mustSay: readonly (readonly string[])[];
  /** None of these may be in the answer. */
  readonly mustNotSay: readonly string[];
};

/** What is wrong with an answer. Both lists are empty for one that passes. */
export type Faults = {
  /** The first phrase of each group that has none of its phrases in the answer. */
  missing: string[];
  /** Each phrase in the answer that must not be there. */
  forbidden: string[];
};

/** Checks an answer by its words alone. No model grades it. */
export function checkAnswer(answer: string, { mustSay, mustNotSay }: AnswerChecks): Faults {
  const cleaned = clean(answer);
  return {
    missing: mustSay
      .filter((group) => !group.some((phrase) => says(cleaned, phrase)))
      .map((group) => group[0] ?? "one of no phrases"),
    forbidden: mustNotSay.filter((phrase) => says(cleaned, phrase)),
  };
}

/**
 * What is wrong with the tools that an answer proposed changes with, or nothing when
 * they are just those that it must. How often it used each doesn't count.
 */
export function proposalFaults(
  proposed: readonly string[],
  mustPropose: readonly string[] = [],
): string[] {
  const named = (tools: readonly string[]) => [...new Set(tools)].sort().join(", ") || "nothing";
  const wanted = named(mustPropose);
  const found = named(proposed);
  return found === wanted ? [] : [`Must propose with: ${wanted}. It proposed with: ${found}.`];
}

/** Whether a cleaned answer has a phrase as whole words, so that "79" isn't found in "179". */
function says(cleaned: string, phrase: string): boolean {
  const wanted = clean(phrase);
  const before = /^[\p{L}\p{N}]/u.test(wanted) ? "(?<![\\p{L}\\p{N}])" : "";
  const after = /[\p{L}\p{N}]$/u.test(wanted) ? "(?![\\p{L}\\p{N}])" : "";
  const literal = wanted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${before}${literal}${after}`, "u").test(cleaned);
}

/** Takes away the differences in writing that don't matter, from an answer and a phrase alike. */
function clean(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\bcannot\b/g, "can't")
    .replace(/\bdo not\b/g, "don't");
}
