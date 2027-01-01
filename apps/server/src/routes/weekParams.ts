import { DaySchema, isDay, periodOf } from "@enzo/shared";
import { z } from "zod";

/** Any day of a week whose Monday and Sunday can both be written as YYYY-MM-DD. */
export const WeekParams = z.object({
  // A pipe and not a second refine, which would run on text that isn't a day
  // too, and `periodOf` throws on that.
  day: DaySchema.pipe(
    z.string().refine((day) => {
      const { firstDay, lastDay } = periodOf("weekly", day);
      return isDay(firstDay) && isDay(lastDay);
    }, "A day's week must be within the years 0000 to 9999"),
  ),
});
