import type { TokenUse } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { chatCost, type ModelPrices } from "./chatCost.ts";

const PRICES: ModelPrices = {
  "made-up-small": { dollarsPerMillionIn: 2, dollarsPerMillionOut: 10 },
  "made-up-large": { dollarsPerMillionIn: 5, dollarsPerMillionOut: 25 },
};

const call = (model: string, tokensIn: number | null, tokensOut: number | null) =>
  ({ model, tokensIn, tokensOut }) satisfies Partial<TokenUse>;

describe("chatCost", () => {
  it("adds up each call at its own model's prices, and nothing for one with no counts", () => {
    const { dollars, unpricedModels } = chatCost(
      [
        call("Claude (made-up-small)", 1_000_000, 100_000),
        call("Claude (made-up-small)", 500_000, 0),
        call("Claude (made-up-small)", null, null),
        call("Claude (made-up-large)", 100_000, 10_000),
        call("Scripted stand-in", 1_000_000, 1_000_000),
        // Free, though its id has a price.
        call("Local (made-up-small)", 1_000_000, 1_000_000),
      ],
      PRICES,
    );

    expect(dollars).toBeCloseTo(4.75, 10);
    expect(unpricedModels).toEqual([]);
  });

  it("names each of Anthropic's models with no price once, by its first call, and no other", () => {
    expect(
      chatCost(
        [
          call("Claude (made-up-new)", 1_000_000, 0),
          call("Scripted stand-in", 1_000_000, 0),
          call("Local (made-up-small)", 1_000_000, 0),
          // Wholly in the form of Claude's name, or it isn't one of Anthropic's.
          call("Not Claude (made-up-new)", 1_000_000, 0),
          call("Claude (constructor)", null, null),
          call("Claude (made-up-new)", 1_000_000, 0),
          call("Claude (made-up-small)", 1_000_000, 0),
        ],
        PRICES,
      ),
    ).toEqual({ dollars: 2, unpricedModels: ["made-up-new", "constructor"] });
  });
});
