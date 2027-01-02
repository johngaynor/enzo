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

/** The name of every setting there is. */
export const SettingNameSchema = z.enum(["show-carry-over-count", "use-ai"]);
export type SettingName = z.infer<typeof SettingNameSchema>;

/** The two values of a setting that is a yes or a no. */
export const OnOffSchema = z.enum(["on", "off"]);
export type OnOff = z.infer<typeof OnOffSchema>;

/** What is sent to turn a setting on or off. */
export const SetOnOffSettingSchema = z.object({
  value: OnOffSchema,
});
export type SetOnOffSetting = z.infer<typeof SetOnOffSettingSchema>;

/** The value each setting has until John changes it. */
export const SETTING_DEFAULTS: Record<SettingName, OnOff> = {
  "show-carry-over-count": "on",
  "use-ai": "on",
};
