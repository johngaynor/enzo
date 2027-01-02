import type { TokenUse } from "@enzo/shared";
import { and, asc, gte, lt } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { tokenUses } from "./schema.ts";

/** Saves what one call to the model used. */
export function addTokenUse(db: Queryable, use: Omit<TokenUse, "id">): void {
  const { calledAt, model, tokensIn, tokensOut } = use;
  db.insert(tokenUses).values({ calledAt, model, tokensIn, tokensOut }).run();
}

/** What the calls used from one moment until just before another, oldest first. */
export function listTokenUses(db: Queryable, from: string, until: string): TokenUse[] {
  return db
    .select()
    .from(tokenUses)
    .where(and(gte(tokenUses.calledAt, from), lt(tokenUses.calledAt, until)))
    .orderBy(asc(tokenUses.calledAt), asc(tokenUses.id))
    .all();
}
