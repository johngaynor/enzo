import type { StressContributor } from "@enzo/shared";
import { asc, eq } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { stressContributors } from "./schema.ts";

/** Every contributor, also each removed one, by id. */
export function listStressContributors(db: Queryable): StressContributor[] {
  return db.select().from(stressContributors).orderBy(asc(stressContributors.id)).all();
}

/** Saves a new contributor, which is on the list, and gives back its row. */
export function addStressContributor(db: Queryable, name: string): StressContributor {
  return db.insert(stressContributors).values({ name }).returning().get();
}

/** Renames a contributor, takes it off the list with the time, or puts it back with `null`. */
export function updateStressContributor(
  db: Queryable,
  id: number,
  fields: Partial<Pick<StressContributor, "name" | "removedAt">>,
): void {
  db.update(stressContributors).set(fields).where(eq(stressContributors.id, id)).run();
}
