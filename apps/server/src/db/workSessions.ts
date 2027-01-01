import type { WorkSession } from "@enzo/shared";
import { asc, eq, isNull } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { workSessions } from "./schema.ts";

/** Saves a new session, which runs from the moment given, and gives back its row. */
export function addWorkSession(db: Queryable, startedAt: string): WorkSession {
  return db.insert(workSessions).values({ startedAt }).returning().get();
}

export function findWorkSession(db: Queryable, id: number): WorkSession | undefined {
  return db.select().from(workSessions).where(eq(workSessions.id, id)).get();
}

/** The session that has no end yet, if there is one. */
export function findRunningWorkSession(db: Queryable): WorkSession | undefined {
  return db.select().from(workSessions).where(isNull(workSessions.endedAt)).get();
}

/** Saves the moment a session ended, and gives back its row. */
export function saveWorkSessionEndedAt(db: Queryable, id: number, endedAt: string): WorkSession {
  return db.update(workSessions).set({ endedAt }).where(eq(workSessions.id, id)).returning().get();
}

/** Deletes a session, finished or running. */
export function deleteWorkSession(db: Queryable, id: number): void {
  db.delete(workSessions).where(eq(workSessions.id, id)).run();
}

/** Every session, by start and then id. */
export function listWorkSessions(db: Queryable): WorkSession[] {
  return db
    .select()
    .from(workSessions)
    .orderBy(asc(workSessions.startedAt), asc(workSessions.id))
    .all();
}
