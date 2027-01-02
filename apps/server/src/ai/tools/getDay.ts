import { type Day, DaySchema, dayOf, weekdayDay } from "@enzo/shared";
import { z } from "zod";
import type { Queryable } from "../../db/open.ts";
import { listTasksSeenOn } from "../../db/tasks.ts";
import { asDaySees } from "../../domain/tasks.ts";
import { type ChatTool, defineChatTool } from "./tool.ts";

const tasksOf = (day: Day, now: Date) => `your tasks for ${weekdayDay(day, dayOf(now))}`;

/**
 * Gives one day's tasks as that day sees them. It counts on the chat's route to
 * have carried over what is due, since a tool never writes.
 */
export function getDayTool(db: Queryable): ChatTool {
  return defineChatTool({
    name: "get_day",
    description:
      "Reads the tasks on one day's list: those planned for it and those carried over from it. Each has an id, which edit_task, complete_task, reopen_task and delete_task take, a title, state (open, done, or carried_over when it was carried over from this day and no longer counts for it), doneOn (the day it was done for, or null), nowOn (the day it is planned for now, or null for none) and timesCarriedOver (how often it had been carried over by this day). A task left unfinished stays open on its day's list until noon the next day. A task that was done on this day but is planned for another, or for none, isn't on this list, so the list may not hold everything done that day.",
    access: "read",
    data: "plans",
    input: z.strictObject({ day: DaySchema.describe("The day, written as YYYY-MM-DD") }),
    status: ({ day }, now) => `Reading ${tasksOf(day, now)}`,
    run: ({ day }, now) => {
      const tasks = listTasksSeenOn(db, day).map(({ task, moves }) => {
        const seen = asDaySees(task, moves, day, now);
        return {
          id: seen.id,
          title: seen.title,
          state: seen.state === "moved" ? "carried_over" : seen.state,
          doneOn: seen.doneOn,
          nowOn: seen.day,
          timesCarriedOver: seen.carryOverCount,
        };
      });
      return { text: JSON.stringify({ day, tasks }), source: tasksOf(day, now) };
    },
  });
}
