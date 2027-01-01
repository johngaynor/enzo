import { sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Small facts the server keeps about itself, one row per name. A job records
 * here how far it has got, such as the last day it carried over, so that it
 * can catch up after the Mac Studio was off.
 */
export const appMeta = sqliteTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
