import type { EditWorkSession, WorkSession } from "@enzo/shared";
import { asc, eq, isNull } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { workSessions } from "./schema.ts";

/** Saves a new session, which runs when its end is `null`, and gives back its row. */
export function addWorkSession(
  db: Queryable,
  session: Pick<WorkSession, "startedAt" | "endedAt">,
): WorkSession {
  const { startedAt, endedAt } = session;
  return db.insert(workSessions).values({ startedAt, endedAt }).returning().get();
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

/** Saves the times that an edit has, and leaves the others as they are. */
export function updateWorkSession(db: Queryable, id: number, edit: EditWorkSession): void {
  const { startedAt, endedAt } = edit;
  // Drizzle leaves out a field that is undefined, and throws when none is left.
  if (startedAt === undefined && endedAt === undefined) {
    return;
  }
  db.update(workSessions).set({ startedAt, endedAt }).where(eq(workSessions.id, id)).run();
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
