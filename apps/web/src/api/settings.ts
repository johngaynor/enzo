import {
  type OnOff,
  type OnOffSettingName,
  SETTING_DEFAULTS,
  type Setting,
  SettingSchema,
} from "@enzo/shared";
import { type QueryClient, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { chatStatusQueries } from "./chatStatus.ts";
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

/** A setting's value, or its default when the server didn't name it. */
function settingValue(settings: Setting[], name: keyof typeof SETTING_DEFAULTS): string {
  return settings.find((setting) => setting.name === name)?.value ?? SETTING_DEFAULTS[name];
}

/** Whether a setting is on. */
export function isSettingOn(settings: Setting[], name: OnOffSettingName): boolean {
  return settingValue(settings, name) === "on";
}

/** The dollars that the chat may cost in a month, in their plain form, or `off` for no limit. */
export function monthlyLimit(settings: Setting[]): string {
  return settingValue(settings, "ai-monthly-limit");
}

/** The id of the chat's model, or `null` when the server didn't name it, since only it knows the default. */
export function chatModel(settings: Setting[]): string | null {
  return settings.find((setting) => setting.name === "chat-model")?.value ?? null;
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

/** A setting, and what to set it to. */
export type SettingToSet =
  | { name: OnOffSettingName; value: OnOff }
  | { name: "ai-monthly-limit" | "chat-model"; value: string };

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
 * Changes a setting. Every screen shows it at once. The server gets such
 * writes one at a time, in order, and the settings are read again after the last.
 * The chat's status, which names the model, is read again after each write of it.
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
    onSettled: (_setting, _error, { name }) => {
      if (name === "chat-model") {
        // Also after a failure, since a write with no answer may have reached the server.
        void queryClient.invalidateQueries({ queryKey: chatStatusQueries.all() });
      }
      // A read while another write waits would show the value before that one. The last one reads.
      if (!anotherWaits(queryClient)) {
        savedIn.delete(queryClient);
        return queryClient.invalidateQueries({ queryKey: settingQueries.all() });
      }
    },
  });
}
