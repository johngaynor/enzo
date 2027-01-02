import {
  ChatUndoRecordSchema,
  ConversationSchema,
  DeliverableDateChangeSchema,
  DeliverableSchema,
  GoalDateChangeSchema,
  GoalSchema,
  HoursTargetSchema,
  SavedChatChangeSchema,
  SavedMessageSchema,
  SettingSchema,
  StressContributorSchema,
  StressRatingContributorSchema,
  StressRatingSchema,
  TaskMoveSchema,
  TaskSchema,
  TokenUseSchema,
  WorkSessionSchema,
  WorkSnapshotSchema,
} from "@enzo/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openTestDatabase } from "../testApp.ts";
import { closeDatabase, type Db } from "./open.ts";
import {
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

const MOMENT = "2027-03-10T09:00:00.123Z";

let db: Db;
beforeEach(() => {
  db = openTestDatabase();
});
afterEach(() => {
  closeDatabase(db);
});

// Each of these adds one made-up row and gives back its id.

function addGoal(more: Partial<typeof goals.$inferInsert> = {}): number {
  const row = { title: "Run a marathon", targetDate: "2027-10-17", ...more };
  return db.insert(goals).values(row).returning().get().id;
}

function addGoalDateChange(goalId: number): number {
  const row = { goalId, oldDate: "2027-10-10", newDate: "2027-10-17", changedAt: MOMENT };
  return db.insert(goalDateChanges).values(row).returning().get().id;
}

function addDeliverable(
  goalId: number,
  more: Partial<typeof deliverables.$inferInsert> = {},
): number {
  const row = {
    goalId,
    title: "Finish a 10 km race",
    startDate: "2027-03-01",
    dueDate: "2027-04-30",
    ...more,
  };
  return db.insert(deliverables).values(row).returning().get().id;
}

function addDeliverableDateChange(deliverableId: number): number {
  const row = { deliverableId, oldDate: "2027-04-23", newDate: "2027-04-30", changedAt: MOMENT };
  return db.insert(deliverableDateChanges).values(row).returning().get().id;
}

function addTask(more: Partial<typeof tasks.$inferInsert> = {}): number {
  const row = { title: "Run 5 km", position: 0, ...more };
  return db.insert(tasks).values(row).returning().get().id;
}

function addTaskMove(taskId: number, more: Partial<typeof taskMoves.$inferInsert> = {}): number {
  const row = {
    taskId,
    fromDay: "2027-03-09",
    toDay: "2027-03-10",
    reason: "carry_over" as const,
    movedAt: MOMENT,
    ...more,
  };
  return db.insert(taskMoves).values(row).returning().get().id;
}

function addSnapshot(more: Partial<typeof snapshots.$inferInsert> = {}): number {
  const row = {
    kind: "daily" as const,
    periodStart: "2027-03-09",
    frozenAt: MOMENT,
    content: { tasks: [{ id: 1, title: "Run 5 km" }] },
    ...more,
  };
  return db.insert(snapshots).values(row).returning().get().id;
}

function addWorkSnapshot(more: Partial<typeof workSnapshots.$inferInsert> = {}): number {
  const row = {
    kind: "weekly" as const,
    periodStart: "2027-03-01",
    frozenAt: MOMENT,
    content: { workedMs: 0 },
    ...more,
  };
  return db.insert(workSnapshots).values(row).returning().get().id;
}

function addWorkSession(more: Partial<typeof workSessions.$inferInsert> = {}): number {
  const row = { startedAt: MOMENT, ...more };
  return db.insert(workSessions).values(row).returning().get().id;
}

function addHoursTarget(more: Partial<typeof hoursTargets.$inferInsert> = {}): number {
  const row = { hoursPerWeek: 40, appliesFrom: "2027-03-08", ...more };
  return db.insert(hoursTargets).values(row).returning().get().id;
}

function addStressRating(more: Partial<typeof stressRatings.$inferInsert> = {}): number {
  const row = { level: 3, ratedAt: MOMENT, ...more };
  return db.insert(stressRatings).values(row).returning().get().id;
}

function addStressContributor(name = "Commute"): number {
  return db.insert(stressContributors).values({ name }).returning().get().id;
}

/** Links a rating to the first contributor that the migration put in. */
function addStressRatingContributor(
  ratingId: number,
  more: Partial<typeof stressRatingContributors.$inferInsert> = {},
): number {
  const row = { ratingId, contributorId: 1, side: "adding" as const, ...more };
  return db.insert(stressRatingContributors).values(row).returning().get().id;
}

function addConversation(): number {
  return db.insert(conversations).values({ startedAt: MOMENT }).returning().get().id;
}

function addMessage(
  conversationId: number,
  more: Partial<typeof conversationMessages.$inferInsert> = {},
): number {
  const row = { conversationId, turn: 1, from: "john" as const, text: "What is left?", ...more };
  return db.insert(conversationMessages).values(row).returning().get().id;
}

function addChatChange(
  conversationId: number,
  more: Partial<typeof chatChanges.$inferInsert> = {},
): number {
  const row = {
    conversationId,
    turn: 1,
    place: 0,
    tool: "create_task",
    input: { title: "Run 5 km" },
    summary: 'Add the task "Run 5 km", with no day',
    state: "waiting" as const,
    ...more,
  };
  return db.insert(chatChanges).values(row).returning().get().id;
}

function addUndoRecord(conversationId: number, turn = 1): number {
  return db.insert(chatUndoRecords).values({ conversationId, turn, rows: [] }).returning().get().id;
}

function addTokenUse(more: Partial<typeof tokenUses.$inferInsert> = {}): number {
  const row = { calledAt: MOMENT, model: "Made up", tokensIn: 1200, tokensOut: 34, ...more };
  return db.insert(tokenUses).values(row).returning().get().id;
}

/** A goal with one of everything that hangs from it. */
function addGoalWithEverything() {
  const goalId = addGoal();
  const goalDateChangeId = addGoalDateChange(goalId);
  const deliverableId = addDeliverable(goalId);
  const deliverableDateChangeId = addDeliverableDateChange(deliverableId);
  const taskId = addTask({ deliverableId });
  const taskMoveId = addTaskMove(taskId);
  return { goalId, goalDateChangeId, deliverableId, deliverableDateChangeId, taskId, taskMoveId };
}

function readEverything() {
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
  };
}

/** What an error says, with what caused it, since Drizzle wraps SQLite's own. */
function refusalOf(change: () => unknown): string {
  const messages: string[] = [];
  try {
    change();
  } catch (error) {
    for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
      messages.push(cause.message);
    }
  }
  return messages.join("\n");
}

describe("the tables", () => {
  it("give back each row as it was saved, in the shape that @enzo/shared gives it", () => {
    const fullGoal = {
      id: 1,
      title: "Run a marathon",
      why: "To feel strong",
      targetDate: "2027-10-17",
      droppedAt: MOMENT,
      achievedOn: "2027-10-16",
    };
    const emptyGoal = { ...fullGoal, id: 2, why: null, droppedAt: null, achievedOn: null };
    const goalDateChange = {
      id: 1,
      goalId: 1,
      oldDate: "2027-10-10",
      newDate: "2027-10-17",
      changedAt: MOMENT,
    };
    const fullDeliverable = {
      id: 1,
      goalId: 1,
      title: "Finish a 10 km race",
      startDate: "2027-03-01",
      dueDate: "2027-04-30",
      finishedOn: "2027-04-28",
      notes: "The one by the river",
    };
    const emptyDeliverable = { ...fullDeliverable, id: 2, finishedOn: null, notes: null };
    const deliverableDateChange = {
      id: 1,
      deliverableId: 1,
      oldDate: "2027-04-23",
      newDate: "2027-04-30",
      changedAt: MOMENT,
    };
    const fullTask = {
      id: 1,
      title: "Run 5 km",
      day: "2027-03-10",
      deliverableId: 1,
      doneOn: "2027-03-10",
      position: 3,
    };
    const emptyTask = { ...fullTask, id: 2, day: null, deliverableId: null, doneOn: null };
    const carryOver = {
      id: 1,
      taskId: 1,
      fromDay: "2027-03-09",
      toDay: "2027-03-10",
      reason: "carry_over" as const,
      movedAt: MOMENT,
    };
    const planned = { ...carryOver, id: 2, fromDay: null, reason: "by_hand" as const };
    const unplanned = { ...carryOver, id: 3, toDay: null, reason: "by_hand" as const };
    const finishedSession = { id: 1, startedAt: MOMENT, endedAt: "2027-03-10T12:30:00.000Z" };
    const runningSession = { ...finishedSession, id: 2, endedAt: null };
    const hoursTarget = { id: 1, hoursPerWeek: 37.5, appliesFrom: "2027-03-08" };
    const noHoursTarget = { id: 2, hoursPerWeek: null, appliesFrom: "2027-03-15" };
    const fullRating = { id: 1, level: 4, ratedAt: MOMENT, note: "Three calls in a row" };
    const emptyRating = { ...fullRating, id: 2, note: null };
    const startingContributors = db.select().from(stressContributors).all();
    const removedContributor = { id: 9, name: "Commute", removedAt: MOMENT };
    const adding = { id: 1, ratingId: 1, contributorId: 9, side: "adding" as const };
    const relieving = { id: 2, ratingId: 1, contributorId: 1, side: "relieving" as const };
    const snapshot = {
      id: 1,
      kind: "weekly" as const,
      periodStart: "2027-03-08",
      frozenAt: MOMENT,
      content: { goals: [{ id: 1, title: "Run a marathon" }], done: 3, note: null },
    };
    const workSnapshot = {
      id: 1,
      kind: "weekly" as const,
      periodStart: "2027-03-01",
      frozenAt: MOMENT,
      content: { workedMs: 3_600_000, hoursTarget: null, ratings: [{ level: 4, ratedAt: MOMENT }] },
    };
    const conversation = { id: 1, startedAt: MOMENT };
    const question = {
      id: 1,
      conversationId: 1,
      turn: 1,
      from: "john" as const,
      text: "What is left?",
      source: null,
      state: null,
    };
    const answer = {
      ...question,
      id: 2,
      from: "enzo" as const,
      text: "Two deliverables are left.",
      source: "From: your goals",
      state: "finished" as const,
    };
    const waitingChange = {
      id: 1,
      conversationId: 1,
      turn: 1,
      place: 0,
      tool: "create_task",
      input: { title: "Run 5 km", day: null },
      summary: 'Add the task "Run 5 km", with no day',
      state: "waiting" as const,
      decidedAt: null,
    };
    const confirmedChange = {
      ...waitingChange,
      id: 2,
      place: 1,
      state: "confirmed" as const,
      decidedAt: MOMENT,
    };
    const undoRecord = {
      id: 1,
      conversationId: 1,
      turn: 1,
      rows: [{ table: "tasks" as const, id: 2, before: null, after: emptyTask }],
    };
    const counted = { id: 1, calledAt: MOMENT, model: "Made up", tokensIn: 1200, tokensOut: 34 };
    const uncounted = { ...counted, id: 2, tokensIn: null, tokensOut: null };
    const setting = { name: "week-starts-on", value: "monday" };
    const saved = {
      goals: [fullGoal, emptyGoal],
      goalDateChanges: [goalDateChange],
      deliverables: [fullDeliverable, emptyDeliverable],
      deliverableDateChanges: [deliverableDateChange],
      tasks: [fullTask, emptyTask],
      taskMoves: [carryOver, planned, unplanned],
      workSessions: [finishedSession, runningSession],
      hoursTargets: [hoursTarget, noHoursTarget],
      stressRatings: [fullRating, emptyRating],
      stressContributors: [...startingContributors, removedContributor],
      stressRatingContributors: [adding, relieving],
      snapshots: [snapshot],
      workSnapshots: [workSnapshot],
      conversations: [conversation],
      conversationMessages: [question, answer],
      chatChanges: [waitingChange, confirmedChange],
      chatUndoRecords: [undoRecord],
      tokenUses: [counted, uncounted],
      settings: [setting],
    };

    db.insert(goals).values(saved.goals).run();
    db.insert(goalDateChanges).values(saved.goalDateChanges).run();
    db.insert(deliverables).values(saved.deliverables).run();
    db.insert(deliverableDateChanges).values(saved.deliverableDateChanges).run();
    db.insert(tasks).values(saved.tasks).run();
    db.insert(taskMoves).values(saved.taskMoves).run();
    db.insert(workSessions).values(saved.workSessions).run();
    db.insert(hoursTargets).values(saved.hoursTargets).run();
    db.insert(stressRatings).values(saved.stressRatings).run();
    db.insert(stressContributors).values(removedContributor).run();
    db.insert(stressRatingContributors).values(saved.stressRatingContributors).run();
    db.insert(snapshots).values(saved.snapshots).run();
    db.insert(workSnapshots).values(saved.workSnapshots).run();
    db.insert(conversations).values(saved.conversations).run();
    db.insert(conversationMessages).values(saved.conversationMessages).run();
    db.insert(chatChanges).values(saved.chatChanges).run();
    db.insert(chatUndoRecords).values(saved.chatUndoRecords).run();
    db.insert(tokenUses).values(saved.tokenUses).run();
    db.insert(settings).values(saved.settings).run();

    const rows = readEverything();
    expect(rows).toStrictEqual(saved);

    // Zod drops a field it doesn't know, so what it gives back is compared too.
    expect({
      goals: GoalSchema.array().parse(rows.goals),
      goalDateChanges: GoalDateChangeSchema.array().parse(rows.goalDateChanges),
      deliverables: DeliverableSchema.array().parse(rows.deliverables),
      deliverableDateChanges: DeliverableDateChangeSchema.array().parse(
        rows.deliverableDateChanges,
      ),
      tasks: TaskSchema.array().parse(rows.tasks),
      taskMoves: TaskMoveSchema.array().parse(rows.taskMoves),
      workSessions: WorkSessionSchema.array().parse(rows.workSessions),
      hoursTargets: HoursTargetSchema.array().parse(rows.hoursTargets),
      stressRatings: StressRatingSchema.array().parse(rows.stressRatings),
      stressContributors: StressContributorSchema.array().parse(rows.stressContributors),
      stressRatingContributors: StressRatingContributorSchema.array().parse(
        rows.stressRatingContributors,
      ),
      snapshots: rows.snapshots,
      workSnapshots: WorkSnapshotSchema.array().parse(rows.workSnapshots),
      conversations: ConversationSchema.array().parse(rows.conversations),
      conversationMessages: SavedMessageSchema.array().parse(rows.conversationMessages),
      chatChanges: SavedChatChangeSchema.array().parse(rows.chatChanges),
      chatUndoRecords: ChatUndoRecordSchema.array().parse(rows.chatUndoRecords),
      tokenUses: TokenUseSchema.array().parse(rows.tokenUses),
      settings: SettingSchema.array().parse(rows.settings),
    }).toStrictEqual(saved);
  });
});

describe("deleting", () => {
  it("a goal deletes its deliverables and every date change, and leaves the tasks and snapshots", () => {
    const gone = addGoalWithEverything();
    addGoalWithEverything();
    addSnapshot();
    const before = readEverything();

    db.delete(goals).where(eq(goals.id, gone.goalId)).run();

    expect(readEverything()).toStrictEqual({
      ...before,
      goals: before.goals.filter((row) => row.id !== gone.goalId),
      goalDateChanges: before.goalDateChanges.filter((row) => row.id !== gone.goalDateChangeId),
      deliverables: before.deliverables.filter((row) => row.id !== gone.deliverableId),
      deliverableDateChanges: before.deliverableDateChanges.filter(
        (row) => row.id !== gone.deliverableDateChangeId,
      ),
      tasks: before.tasks.map((row) =>
        row.id === gone.taskId ? { ...row, deliverableId: null } : row,
      ),
    });
  });

  it("a deliverable deletes its date changes, and leaves its tasks with no deliverable", () => {
    const gone = addGoalWithEverything();
    addGoalWithEverything();
    const before = readEverything();

    db.delete(deliverables).where(eq(deliverables.id, gone.deliverableId)).run();

    expect(readEverything()).toStrictEqual({
      ...before,
      deliverables: before.deliverables.filter((row) => row.id !== gone.deliverableId),
      deliverableDateChanges: before.deliverableDateChanges.filter(
        (row) => row.id !== gone.deliverableDateChangeId,
      ),
      tasks: before.tasks.map((row) =>
        row.id === gone.taskId ? { ...row, deliverableId: null } : row,
      ),
    });
  });

  it("a task deletes its moves", () => {
    const gone = addGoalWithEverything();
    addGoalWithEverything();
    const before = readEverything();

    db.delete(tasks).where(eq(tasks.id, gone.taskId)).run();

    expect(readEverything()).toStrictEqual({
      ...before,
      tasks: before.tasks.filter((row) => row.id !== gone.taskId),
      taskMoves: before.taskMoves.filter((row) => row.id !== gone.taskMoveId),
    });
  });
});

describe("the database's own checks", () => {
  it.each<[string, () => unknown, string]>([
    [
      "a deliverable due before it starts",
      () => addDeliverable(addGoal(), { startDate: "2027-03-01", dueDate: "2027-02-28" }),
      "CHECK constraint failed: deliverables_due_on_or_after_start",
    ],
    [
      "a negative position",
      () => addTask({ position: -1 }),
      "CHECK constraint failed: tasks_position_whole",
    ],
    [
      "a position that isn't whole",
      () => addTask({ position: 1.5 }),
      "CHECK constraint failed: tasks_position_whole",
    ],
    [
      "a task move with both days empty",
      () => addTaskMove(addTask(), { fromDay: null, toDay: null }),
      "CHECK constraint failed: task_moves_has_a_day",
    ],
    [
      "an unknown move reason",
      () => addTaskMove(addTask(), { reason: "made_up" as "by_hand" }),
      "CHECK constraint failed: task_moves_reason",
    ],
    [
      "an unknown snapshot kind",
      () => addSnapshot({ kind: "yearly" as "daily" }),
      "CHECK constraint failed: snapshots_kind",
    ],
    [
      "a second snapshot of the same kind and period",
      () => [addSnapshot(), addSnapshot()],
      "UNIQUE constraint failed: snapshots.kind, snapshots.period_start",
    ],
    [
      "a work snapshot of a day",
      () => addWorkSnapshot({ kind: "daily" as "weekly" }),
      "CHECK constraint failed: work_snapshots_kind",
    ],
    [
      "a second work snapshot of the same kind and period",
      () => [addWorkSnapshot(), addWorkSnapshot()],
      "UNIQUE constraint failed: work_snapshots.kind, work_snapshots.period_start",
    ],
    [
      "a session that ends before it starts",
      () => addWorkSession({ endedAt: "2027-03-10T09:00:00.122Z" }),
      "CHECK constraint failed: work_sessions_end_on_or_after_start",
    ],
    [
      "a target of 0 hours",
      () => addHoursTarget({ hoursPerWeek: 0 }),
      "CHECK constraint failed: hours_targets_hours",
    ],
    [
      "a target of more hours than a week has",
      () => addHoursTarget({ hoursPerWeek: 168.5 }),
      "CHECK constraint failed: hours_targets_hours",
    ],
    [
      "a second target from the same day",
      () => [addHoursTarget(), addHoursTarget({ hoursPerWeek: 32 })],
      "UNIQUE constraint failed: hours_targets.applies_from",
    ],
    [
      "a stress level below 1",
      () => addStressRating({ level: 0 }),
      "CHECK constraint failed: stress_ratings_level",
    ],
    [
      "a stress level above 5",
      () => addStressRating({ level: 6 }),
      "CHECK constraint failed: stress_ratings_level",
    ],
    [
      "a stress level that isn't whole",
      () => addStressRating({ level: 2.5 }),
      "CHECK constraint failed: stress_ratings_level",
    ],
    [
      "a second contributor with the same name in other letters",
      () => addStressContributor("sLEEP"),
      "UNIQUE constraint failed: index 'stress_contributors_name'",
    ],
    [
      "a contributor on both sides of one rating",
      () => {
        const ratingId = addStressRating();
        addStressRatingContributor(ratingId, { side: "adding" });
        addStressRatingContributor(ratingId, { side: "relieving" });
      },
      "UNIQUE constraint failed: stress_rating_contributors.rating_id, stress_rating_contributors.contributor_id",
    ],
    [
      "an unknown side",
      () => addStressRatingContributor(addStressRating(), { side: "made_up" as "adding" }),
      "CHECK constraint failed: stress_rating_contributors_side",
    ],
    [
      "a turn below 1",
      () => addMessage(addConversation(), { turn: 0 }),
      "CHECK constraint failed: conversation_messages_turn",
    ],
    [
      "a turn that isn't whole",
      () => addMessage(addConversation(), { turn: 1.5 }),
      "CHECK constraint failed: conversation_messages_turn",
    ],
    [
      "a message from someone else",
      () => addMessage(addConversation(), { from: "system" as "enzo", state: "finished" }),
      "CHECK constraint failed: conversation_messages_from",
    ],
    [
      "an unknown state of an answer",
      () => addMessage(addConversation(), { from: "enzo", state: "tired" as "failed" }),
      "CHECK constraint failed: conversation_messages_state",
    ],
    [
      "a question with a state",
      () => addMessage(addConversation(), { state: "finished" }),
      "CHECK constraint failed: conversation_messages_state_of_answers",
    ],
    [
      "an answer with no state",
      () => addMessage(addConversation(), { from: "enzo" }),
      "CHECK constraint failed: conversation_messages_state_of_answers",
    ],
    [
      "a second question in the same turn",
      () => {
        const conversationId = addConversation();
        addMessage(conversationId);
        addMessage(conversationId);
      },
      "UNIQUE constraint failed: conversation_messages.conversation_id, conversation_messages.turn, conversation_messages.from",
    ],
    [
      "a change in turn 0",
      () => addChatChange(addConversation(), { turn: 0 }),
      "CHECK constraint failed: chat_changes_turn",
    ],
    [
      "a change in a place that isn't whole",
      () => addChatChange(addConversation(), { place: 0.5 }),
      "CHECK constraint failed: chat_changes_place_whole",
    ],
    [
      "an unknown state of a change",
      () =>
        addChatChange(addConversation(), { state: "made_up" as "confirmed", decidedAt: MOMENT }),
      "CHECK constraint failed: chat_changes_state",
    ],
    [
      "a change that waits and was decided",
      () => addChatChange(addConversation(), { decidedAt: MOMENT }),
      "CHECK constraint failed: chat_changes_decided",
    ],
    [
      "a cancelled change with no moment",
      () => addChatChange(addConversation(), { state: "cancelled" }),
      "CHECK constraint failed: chat_changes_decided",
    ],
    [
      "a second change in the same place",
      () => {
        const conversationId = addConversation();
        addChatChange(conversationId);
        addChatChange(conversationId);
      },
      "UNIQUE constraint failed: chat_changes.conversation_id, chat_changes.turn, chat_changes.place",
    ],
    [
      "an undo record of turn 0",
      () => addUndoRecord(addConversation(), 0),
      "CHECK constraint failed: chat_undo_records_turn",
    ],
    [
      "a second undo record of the same answer",
      () => {
        const conversationId = addConversation();
        addUndoRecord(conversationId);
        addUndoRecord(conversationId);
      },
      "UNIQUE constraint failed: chat_undo_records.conversation_id, chat_undo_records.turn",
    ],
    [
      "only one count of tokens",
      () => addTokenUse({ tokensOut: null }),
      "CHECK constraint failed: token_uses_counts",
    ],
    [
      "a count of tokens below 0",
      () => addTokenUse({ tokensIn: -1 }),
      "CHECK constraint failed: token_uses_counts",
    ],
    [
      "a count of tokens that isn't whole",
      () => addTokenUse({ tokensOut: 1.5 }),
      "CHECK constraint failed: token_uses_counts",
    ],
  ])("refuse %s", (_what, change, message) => {
    expect(refusalOf(change)).toContain(message);
  });

  it.each<[string, () => unknown]>([
    [
      "a deliverable due on its start day",
      () => addDeliverable(addGoal(), { startDate: "2027-03-01", dueDate: "2027-03-01" }),
    ],
    ["position 0", () => addTask({ position: 0 })],
    ["a task move from no day", () => addTaskMove(addTask(), { fromDay: null })],
    ["a task move to no day", () => addTaskMove(addTask(), { toDay: null })],
    [
      "two kinds of snapshot for periods that start on the same day",
      () => [addSnapshot({ kind: "daily" }), addSnapshot({ kind: "weekly" })],
    ],
    [
      "a weekly and a monthly work snapshot for periods that start on the same day",
      () => [addWorkSnapshot({ kind: "weekly" }), addWorkSnapshot({ kind: "monthly" })],
    ],
    ["a session that ends the moment it starts", () => addWorkSession({ endedAt: MOMENT })],
    ["a target of every hour of the week", () => addHoursTarget({ hoursPerWeek: 168 })],
    ["the lowest stress level", () => addStressRating({ level: 1 })],
    ["the highest stress level", () => addStressRating({ level: 5 })],
    ["a call of 0 tokens", () => addTokenUse({ tokensIn: 0, tokensOut: 0 })],
  ])("accept %s", (_what, change) => {
    expect(change).not.toThrow();
  });
});

describe("a moment", () => {
  it("is an ISO string in code and whole milliseconds in the file", () => {
    addGoal({ droppedAt: MOMENT });

    expect(
      db.$client.prepare("select dropped_at as at, typeof(dropped_at) as type from goals").get(),
    ).toEqual({ at: Date.UTC(2027, 2, 10, 9, 0, 0, 123), type: "integer" });
    expect(db.select().from(goals).get()?.droppedAt).toBe(MOMENT);
  });

  it.each(["nonsense", "2027-03-10", "March 10, 2027"])("can't be saved as %s", (text) => {
    expect(refusalOf(() => addGoal({ droppedAt: text }))).toContain("Not a moment");
    expect(db.select().from(goals).all()).toEqual([]);
  });
});

describe("the id of a deleted row", () => {
  it.each<[string, () => number]>([
    ["goals", () => addGoal()],
    ["goal_date_changes", () => addGoalDateChange(1)],
    ["deliverables", () => addDeliverable(1)],
    ["deliverable_date_changes", () => addDeliverableDateChange(1)],
    ["tasks", () => addTask()],
    ["task_moves", () => addTaskMove(1)],
    ["snapshots", () => addSnapshot()],
    ["work_snapshots", () => addWorkSnapshot()],
    ["work_sessions", () => addWorkSession()],
    ["hours_targets", () => addHoursTarget()],
    ["stress_ratings", () => addStressRating()],
    ["stress_contributors", () => addStressContributor()],
    ["stress_rating_contributors", () => addStressRatingContributor(addStressRating())],
    ["conversations", () => addConversation()],
    ["conversation_messages", () => addMessage(addConversation())],
    ["chat_changes", () => addChatChange(addConversation())],
    ["chat_undo_records", () => addUndoRecord(addConversation())],
    ["token_uses", () => addTokenUse()],
  ])("is never handed out again in %s", (table, add) => {
    addGoalWithEverything();
    const deleted = add();
    db.$client.prepare(`delete from ${table} where id = ?`).run(deleted);

    expect(add()).toBe(deleted + 1);
  });
});
