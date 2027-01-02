import { SETTING_DEFAULTS, type Setting, type SettingName } from "@enzo/shared";
import { eq } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { settings } from "./schema.ts";

function findSetting(db: Queryable, name: SettingName): Setting | undefined {
  return db.select().from(settings).where(eq(settings.name, name)).get();
}

/** A setting as it was saved, or with its default when John hasn't changed it. */
export function getSetting(db: Queryable, name: keyof typeof SETTING_DEFAULTS): Setting {
  return findSetting(db, name) ?? { name, value: SETTING_DEFAULTS[name] };
}

/** The id of the model that John picked for the chat, or the configured one until he picks. */
export function getChatModel(db: Queryable, configuredModel: string): string {
  return findSetting(db, "chat-model")?.value ?? configuredModel;
}

/** Saves a setting, replacing what was there. The caller has checked that the value fits the name. */
export function setSetting(db: Queryable, name: SettingName, value: string): void {
  db.insert(settings)
    .values({ name, value })
    .onConflictDoUpdate({ target: settings.name, set: { value } })
    .run();
}
