import {
  type OnOff,
  SETTING_DEFAULTS,
  type Setting,
  type SettingName,
  SettingSchema,
} from "@enzo/shared";
import { type QueryClient, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { getJson, sendJson } from "./http.ts";

export const settingQueries = {
  all: () => ["settings"] as const,
  /** Every setting that is saved on the server. */
  list: () =>
    queryOptions({
      queryKey: [...settingQueries.all(), "list"],
      queryFn: ({ signal }) => getJson("/api/settings", z.array(SettingSchema), signal),
    }),
};

/** Whether a setting is on, or is by default when the server didn't name it. */
export function isSettingOn(settings: Setting[], name: SettingName): boolean {
  const value = settings.find((setting) => setting.name === name)?.value ?? SETTING_DEFAULTS[name];
  return value === "on";
}

/**
 * Shows at once that the AI is off, which the server has just said, and reads the settings again.
 * John may have turned it off on his other device.
 */
export function noteAiOff(queryClient: QueryClient): void {
  queryClient.setQueryData(settingQueries.list().queryKey, (settings) =>
    settings ? withSetting(settings, { name: "use-ai", value: "off" }) : undefined,
  );
  void queryClient.invalidateQueries({ queryKey: settingQueries.all() });
}

/** A setting, and whether to turn it on or off. */
export type SettingToSet = { name: SettingName; value: OnOff };

export type SetSettingOptions = {
  /**
   * Told of each write that failed, also when a later one waits. The mutation's
   * own `error` is only that of the last write.
   */
  onFailed?: (error: Error, input: SettingToSet) => void;
};

/**
 * The settings as the server last had them, for each cache in which a write waits.
 * The cache itself then shows values that may never be saved.
 */
const savedIn = new WeakMap<QueryClient, Setting[]>();

const withSetting = (settings: Setting[], setting: Setting) => [
  ...settings.filter(({ name }) => name !== setting.name),
  setting,
];

/** Whether another write of a setting waits, besides the one that asks. */
const anotherWaits = (queryClient: QueryClient) =>
  queryClient.isMutating({ mutationKey: settingQueries.all() }) > 1;

/**
 * Turns a setting on or off. Every screen shows it at once. The server gets such
 * writes one at a time, in order, and the settings are read again after the last.
 */
export function useSetSetting({ onFailed }: SetSettingOptions = {}) {
  const queryClient = useQueryClient();
  const { queryKey } = settingQueries.list();
  return useMutation({
    mutationKey: settingQueries.all(),
    scope: { id: "settings" },
    mutationFn: ({ name, value }: SettingToSet) =>
      sendJson(`/api/settings/${name}`, SettingSchema, { method: "PUT", body: { value } }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: settingQueries.all() });
      const shown = queryClient.getQueryData(queryKey);
      if (shown) {
        if (!savedIn.has(queryClient)) {
          savedIn.set(queryClient, shown);
        }
        queryClient.setQueryData(queryKey, withSetting(shown, input));
      }
    },
    onSuccess: (setting) => {
      const saved = savedIn.get(queryClient);
      if (saved) {
        savedIn.set(queryClient, withSetting(saved, setting));
      }
    },
    onError: (error, input) => {
      // What a later press set is what John wants to see.
      if (!anotherWaits(queryClient)) {
        queryClient.setQueryData(queryKey, savedIn.get(queryClient));
      }
      onFailed?.(error, input);
    },
    onSettled: () => {
      // A read while another write waits would show the value before that one. The last one reads.
      if (!anotherWaits(queryClient)) {
        savedIn.delete(queryClient);
        return queryClient.invalidateQueries({ queryKey: settingQueries.all() });
      }
    },
  });
}
