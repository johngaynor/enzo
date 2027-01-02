import { type ChatCost, dayOf, periodOf, type TokenUse } from "@enzo/shared";
import { dayBounds } from "./days.ts";

/** What each of Anthropic's models costs, by its id. */
export type ModelPrices = Readonly<
  Record<string, { dollarsPerMillionIn: number; dollarsPerMillionOut: number }>
>;

/** The first moment of the month that `now` is in, local time, and the first moment of the next. */
export function monthBounds(now: Date): { from: Date; until: Date } {
  const { firstDay, lastDay } = periodOf("monthly", dayOf(now));
  return { from: dayBounds(firstDay).from, until: dayBounds(lastDay).until };
}

/**
 * What these calls cost. A call with no counts adds nothing. A model of Anthropic's with no
 * price is named, once, in the order of the calls. Any other model, such as the stand-in, is free.
 */
export function chatCost(
  uses: readonly Pick<TokenUse, "model" | "tokensIn" | "tokensOut">[],
  prices: ModelPrices,
): ChatCost {
  let millionthsOfDollars = 0;
  const unpriced = new Set<string>();
  for (const { model, tokensIn, tokensOut } of uses) {
    const id = anthropicId(model);
    if (id === undefined) {
      continue;
    }
    const price = Object.hasOwn(prices, id) ? prices[id] : undefined;
    if (!price) {
      unpriced.add(id);
      continue;
    }
    millionthsOfDollars +=
      (tokensIn ?? 0) * price.dollarsPerMillionIn + (tokensOut ?? 0) * price.dollarsPerMillionOut;
  }
  return { dollars: millionthsOfDollars / 1_000_000, unpricedModels: [...unpriced] };
}

/** The model's id, from the name that `createAnthropicModel` gives it: "Claude (<id>)". */
function anthropicId(name: string): string | undefined {
  return /^Claude \((.+)\)$/.exec(name)?.[1];
}
