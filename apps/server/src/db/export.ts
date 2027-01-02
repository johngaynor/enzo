import type { Export, RecordedRow } from "@enzo/shared";
import { sql } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import {
  appMeta,
  chatChanges,
  chatUndoRecords,
  conversationMessages,
  conversations,
  deliverableDateChanges,
  deliverables,
  goalDateChanges,
  goals,
  hoursTargets,
  settings,
  snapshots,
  stressContributors,
  stressRatingContributors,
  stressRatings,
  taskMoves,
  tasks,
  tokenUses,
  workSessions,
  workSnapshots,
} from "./schema.ts";

/** Every row of the tables that the chat's changes can touch: goals, deliverables, tasks and their history. */
export function readPlanTables(db: Queryable): Pick<Export, RecordedRow["table"]> {
  return {
    goals: db.select().from(goals).all(),
    goalDateChanges: db.select().from(goalDateChanges).all(),
    deliverables: db.select().from(deliverables).all(),
    deliverableDateChanges: db.select().from(deliverableDateChanges).all(),
    tasks: db.select().from(tasks).all(),
    taskMoves: db.select().from(taskMoves).all(),
  };
}

/**
 * Every row of every table. It must never wait between two reads: with no
 * `await`, nothing can be saved in the middle, so the lists agree.
 */
export function readEveryTable(db: Queryable): Omit<Export, "exportedAt"> {
  return {
    ...readPlanTables(db),
    workSessions: db.select().from(workSessions).all(),
    hoursTargets: db.select().from(hoursTargets).all(),
    stressRatings: db.select().from(stressRatings).all(),
    stressContributors: db.select().from(stressContributors).all(),
    stressRatingContributors: db.select().from(stressRatingContributors).all(),
    snapshots: db.select().from(snapshots).all(),
    workSnapshots: db.select().from(workSnapshots).all(),
    conversations: db.select().from(conversations).all(),
    conversationMessages: db.select().from(conversationMessages).all(),
    chatChanges: db.select().from(chatChanges).all(),
    chatUndoRecords: db.select().from(chatUndoRecords).all(),
    tokenUses: db.select().from(tokenUses).all(),
    settings: db.select().from(settings).all(),
    appMeta: db.select().from(appMeta).all(),
  };
}

/**
 * Deletes every row of every table, also the stress contributors that a migration put
 * in, and has SQLite hand out ids from 1 again.
 * Ids may start over only because the snapshots go too: one that stayed could
 * hold the id of a deleted row. Only the seed of the development database calls
 * this, inside its transaction.
 */
export function clearEveryTable(db: Queryable): void {
  // Rows that point at others go before the ones they point at.
  const tables = [
    taskMoves,
    tasks,
    deliverableDateChanges,
    deliverables,
    goalDateChanges,
    goals,
    workSessions,
    hoursTargets,
    stressRatingContributors,
    stressRatings,
    stressContributors,
    snapshots,
    workSnapshots,
    chatChanges,
    chatUndoRecords,
    conversationMessages,
    conversations,
    tokenUses,
    settings,
    appMeta,
  ];
  for (const table of tables) {
    db.delete(table).run();
  }
  db.run(sql`delete from sqlite_sequence`);
}
