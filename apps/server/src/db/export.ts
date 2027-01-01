import type { Export } from "@enzo/shared";
import type { Queryable } from "./open.ts";
import {
  appMeta,
  conversationMessages,
  conversations,
  deliverableDateChanges,
  deliverables,
  goalDateChanges,
  goals,
  hoursTargets,
  settings,
  snapshots,
  stressRatings,
  taskMoves,
  tasks,
  tokenUses,
  workSessions,
} from "./schema.ts";

/**
 * Every row of every table. It must never wait between two reads: with no
 * `await`, nothing can be saved in the middle, so the lists agree.
 */
export function readEveryTable(db: Queryable): Omit<Export, "exportedAt"> {
  return {
    goals: db.select().from(goals).all(),
    goalDateChanges: db.select().from(goalDateChanges).all(),
    deliverables: db.select().from(deliverables).all(),
    deliverableDateChanges: db.select().from(deliverableDateChanges).all(),
    tasks: db.select().from(tasks).all(),
    taskMoves: db.select().from(taskMoves).all(),
    workSessions: db.select().from(workSessions).all(),
    hoursTargets: db.select().from(hoursTargets).all(),
    stressRatings: db.select().from(stressRatings).all(),
    snapshots: db.select().from(snapshots).all(),
    conversations: db.select().from(conversations).all(),
    conversationMessages: db.select().from(conversationMessages).all(),
    tokenUses: db.select().from(tokenUses).all(),
    settings: db.select().from(settings).all(),
    appMeta: db.select().from(appMeta).all(),
  };
}
