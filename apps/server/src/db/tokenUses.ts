import type { TokenUse } from "@enzo/shared";
import type { Queryable } from "./open.ts";
import { tokenUses } from "./schema.ts";

/** Saves what one call to the model used. */
export function addTokenUse(db: Queryable, use: Omit<TokenUse, "id">): void {
  const { calledAt, model, tokensIn, tokensOut } = use;
  db.insert(tokenUses).values({ calledAt, model, tokensIn, tokensOut }).run();
}
