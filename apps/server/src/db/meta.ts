import { eq } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { appMeta } from "./schema.ts";

/** The value saved under a name, or undefined when nothing has been saved. */
export function getMeta(db: Queryable, key: string): string | undefined {
  return db.select().from(appMeta).where(eq(appMeta.key, key)).get()?.value;
}

/** Saves a value under a name, replacing what was there. */
export function setMeta(db: Queryable, key: string, value: string): void {
  db.insert(appMeta)
    .values({ key, value })
    .onConflictDoUpdate({ target: appMeta.key, set: { value } })
    .run();
}
