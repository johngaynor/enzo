import { type OnOff, SETTING_DEFAULTS, type Setting, type SettingName } from "@enzo/shared";
import { eq } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { settings } from "./schema.ts";

/** A setting as it was saved, or with its default when John hasn't changed it. */
export function getSetting(db: Queryable, name: SettingName): Setting {
  const saved = db.select().from(settings).where(eq(settings.name, name)).get();
  return saved ?? { name, value: SETTING_DEFAULTS[name] };
}

/** Saves a setting, replacing what was there. */
export function setSetting(db: Queryable, name: SettingName, value: OnOff): void {
  db.insert(settings)
    .values({ name, value })
    .onConflictDoUpdate({ target: settings.name, set: { value } })
    .run();
}
