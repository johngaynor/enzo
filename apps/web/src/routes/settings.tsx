import { dayOf } from "@enzo/shared";
import { noop } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { backupQueries } from "../api/backups.ts";
import { chatCostQueries } from "../api/chatCost.ts";
import { chatStatusQueries } from "../api/chatStatus.ts";
import { hoursTargetQueries } from "../api/hoursTarget.ts";
import { settingQueries } from "../api/settings.ts";
import { stressContributorQueries } from "../api/stressContributors.ts";
import { workSessionQueries } from "../api/workSessions.ts";
import { SettingsScreen } from "../screens/SettingsScreen.tsx";

export const Route = createFileRoute("/settings")({
  staticData: { navigationItem: "settings" },
  loader: async ({ context }) => {
    const { queryClient, now } = context;
    const week = workSessionQueries.week(dayOf(now()));
    // The screen shows without the week, the targets, the cost and the contributors, so nothing
    // waits for them.
    void queryClient.query({ ...week, staleTime: "static" }).catch(noop);
    void queryClient.query({ ...hoursTargetQueries.list(), staleTime: "static" }).catch(noop);
    void queryClient.query({ ...chatCostQueries.thisMonth(), staleTime: "static" }).catch(noop);
    void queryClient.query({ ...stressContributorQueries.list(), staleTime: "static" }).catch(noop);
    await Promise.all([
      queryClient.query({ ...settingQueries.list(), staleTime: "static" }),
      queryClient.query({ ...backupQueries.last(), staleTime: "static" }),
      queryClient.query({ ...chatStatusQueries.current(), staleTime: "static" }),
    ]);
  },
  component: SettingsScreen,
});
