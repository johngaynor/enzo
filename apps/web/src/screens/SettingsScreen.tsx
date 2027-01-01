import { dayOf } from "@enzo/shared";
import {
  Card,
  CardStack,
  PageHeader,
  SettingRow,
  SettingTime,
  StatusLabel,
  Tabs,
  type TabsOption,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { backupQueries } from "../api/backups.ts";
import { dayAndTime } from "../days.ts";
import { currentLook, type Density, type Mode, saveDensity, saveMode } from "../look.ts";
import { useNow } from "../useNow.ts";

const modes: TabsOption<Mode>[] = [
  { value: "system", label: "System" },
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];

const densities: TabsOption<Density>[] = [
  { value: "compact", label: "Compact" },
  { value: "comfortable", label: "Comfortable" },
];

/** What John can set, and how his data is. The look is this device's own, so it never goes to the server. */
export function SettingsScreen() {
  const [look, setLook] = useState(currentLook);

  return (
    <>
      <PageHeader eyebrow="Enzo version 1" title="Settings" />
      <CardStack>
        <Card title="Look">
          <SettingRow name="Mode" caption="Dark, light, or whatever this device is set to.">
            <Tabs
              label="Mode"
              options={modes}
              value={look.mode}
              onValueChange={(mode) => {
                saveMode(mode);
                setLook(currentLook());
              }}
            />
          </SettingRow>
          <SettingRow
            name="Density"
            caption="Compact fits more rows. Touch targets stay 44px on a phone either way."
          >
            <Tabs
              label="Density"
              options={densities}
              value={look.density}
              onValueChange={(density) => {
                saveDensity(density);
                setLook(currentLook());
              }}
            />
          </SettingRow>
        </Card>
        <DataCard />
      </CardStack>
    </>
  );
}

/** That John's data is safe, and that this device reaches it. */
function DataCard() {
  const { now } = useNow();
  const { lastBackupAt } = useSuspenseQuery(backupQueries.last()).data;

  return (
    <Card title="Data">
      <SettingRow
        name="Backups"
        caption="Saved on the Mac Studio each night. The last 30 are kept."
      >
        {lastBackupAt === null ? (
          "– No backup made yet"
        ) : (
          <SettingTime>
            {`Last backup ${dayAndTime(new Date(lastBackupAt), dayOf(now))}`}
          </SettingTime>
        )}
      </SettingRow>
      <SettingRow name="Connection" caption="This device reaches Enzo on the Mac Studio.">
        {/* It goes by the last request: when one gets no answer, `RootLayout` hides the screen. */}
        <StatusLabel status="connected" />
      </SettingRow>
    </Card>
  );
}
