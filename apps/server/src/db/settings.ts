import { SETTING_DEFAULTS, type Setting, type SettingName } from "@enzo/shared";
import { eq } from "drizzle-orm";
import { isLostPick, type LocalModel } from "../domain/chatModel.ts";
import type { Queryable } from "./open.ts";
import { settings } from "./schema.ts";

function findSetting(db: Queryable, name: SettingName): Setting | undefined {
  return db.select().from(settings).where(eq(settings.name, name)).get();
}

/** A setting as it was saved, or with its default when John hasn't changed it. */
export function getSetting(db: Queryable, name: keyof typeof SETTING_DEFAULTS): Setting {
  return findSetting(db, name) ?? { name, value: SETTING_DEFAULTS[name] };
}

/**
 * The model that John picked for the chat, or the configured one until he picks, and also while
 * his pick is a local model that the environment doesn't name. The pick itself stays saved.
 */
export function getChatModel(
  db: Queryable,
  configuredModel: string,
  localModel: LocalModel | undefined,
): string {
  const pick = findSetting(db, "chat-model")?.value;
  return pick === undefined || isLostPick(pick, localModel) ? configuredModel : pick;
}

/** Saves a setting, replacing what was there. The caller has checked that the value fits the name. */
export function setSetting(db: Queryable, name: SettingName, value: string): void {
  db.insert(settings)
    .values({ name, value })
    .onConflictDoUpdate({ target: settings.name, set: { value } })
    .run();
}
