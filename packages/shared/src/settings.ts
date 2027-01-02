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

/** The name of every setting that is a yes or a no. */
export const OnOffSettingNameSchema = z.enum([
  "show-carry-over-count",
  "use-ai",
  "show-work",
  "show-mentals",
]);
export type OnOffSettingName = z.infer<typeof OnOffSettingNameSchema>;

/** The name of every setting there is. */
export const SettingNameSchema = z.enum([
  ...OnOffSettingNameSchema.options,
  "ai-monthly-limit",
  "chat-model",
]);
export type SettingName = z.infer<typeof SettingNameSchema>;

/** The two values of a setting that is a yes or a no. */
export const OnOffSchema = z.enum(["on", "off"]);
export type OnOff = z.infer<typeof OnOffSchema>;

/** What is sent to turn a setting on or off. */
export const SetOnOffSettingSchema = z.object({
  value: OnOffSchema,
});
export type SetOnOffSetting = z.infer<typeof SetOnOffSettingSchema>;

/**
 * The dollars that the chat may cost in a month, as text: above 0, in digits with at most two
 * decimals. It gives the plain form, so that `5.00` is `5`.
 */
export const MonthlyLimitAmountSchema = z
  .string()
  .regex(/^(?=.*[1-9])\d+(\.\d{1,2})?$/, "An amount is above 0, with at most two decimals")
  .transform((text) =>
    text
      .replace(/^0+(?=\d)/, "")
      .replace(/(\.\d*?)0+$/, "$1")
      .replace(/\.$/, ""),
  );

/** What is sent to set the chat's monthly limit, or to take it away with `off`. */
export const SetMonthlyLimitSchema = z.object({
  value: z.union([z.literal("off"), MonthlyLimitAmountSchema]),
});
export type SetMonthlyLimit = z.infer<typeof SetMonthlyLimitSchema>;

/**
 * The value each setting has until John changes it. `chat-model` has none here: it is then
 * the model that the server was started with, which only the server knows.
 */
export const SETTING_DEFAULTS: Record<Exclude<SettingName, "chat-model">, string> = {
  "show-carry-over-count": "on",
  "use-ai": "on",
  "show-work": "on",
  "show-mentals": "on",
  "ai-monthly-limit": "off",
};
