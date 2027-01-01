import { z } from "zod";

/** A setting, which is found by its name and has no id. */
export const SettingSchema = z.object({
  name: z.string(),
  value: z.string(),
});
export type Setting = z.infer<typeof SettingSchema>;

/** What is sent to set a setting, whether or not it has a value yet. */
export const SetSettingSchema = z.object({
  value: z.string(),
});
export type SetSetting = z.infer<typeof SetSettingSchema>;
