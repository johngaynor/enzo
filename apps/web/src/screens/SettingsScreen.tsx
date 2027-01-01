import { dayOf, type SettingName } from "@enzo/shared";
import {
  Button,
  Card,
  CardBody,
  CardStack,
  Checkbox,
  Download,
  ErrorMessage,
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
import { useExportData } from "../api/export.ts";
import { HttpError, UnreachableError } from "../api/http.ts";
import { isSettingOn, settingQueries, useSetSetting } from "../api/settings.ts";
import { dayAndTime } from "../days.ts";
import { currentLook, type Density, type Mode, saveDensity, saveMode } from "../look.ts";
import { useNow } from "../useNow.ts";
import { failureLine } from "./writeFailed.ts";

const modes: TabsOption<Mode>[] = [
  { value: "system", label: "System" },
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];

const densities: TabsOption<Density>[] = [
  { value: "compact", label: "Compact" },
  { value: "comfortable", label: "Comfortable" },
];

const carryOverCount: SettingName = "show-carry-over-count";
const carryOverCountLabel = "Show how many times a task has carried over";

/** Whether Today shows the carry-over count, which the server keeps, and two facts that can't be changed. */
function DaysAndWeeksCard() {
  const { data: settings } = useSuspenseQuery(settingQueries.list());
  // Why each write since the last press failed. Several can wait, and each may be refused.
  const [failures, setFailures] = useState<string[]>([]);
  const setSetting = useSetSetting({
    onFailed: (error) => {
      const line = failureLine(
        error,
        "changed the setting",
        "The setting couldn't be saved",
        "box",
      );
      setFailures((others) => (others.includes(line) ? others : [...others, line]));
    },
  });

  return (
    <Card title="Days and weeks">
      {failures.length > 0 ? (
        <CardBody>
          {failures.map((line) => (
            <ErrorMessage key={line}>{line}</ErrorMessage>
          ))}
        </CardBody>
      ) : null}
      <SettingRow name={carryOverCountLabel} caption="A small plain number beside the task.">
        <Checkbox
          label={carryOverCountLabel}
          checked={isSettingOn(settings, carryOverCount)}
          onCheckedChange={(checked) => {
            setFailures([]);
            setSetting.mutate({ name: carryOverCount, value: checked ? "on" : "off" });
          }}
        />
      </SettingRow>
      <SettingRow name="Week starts on" caption="Weekly snapshots run from this day.">
        Monday
      </SettingRow>
      <SettingRow name="A day stays open until" caption="After this time the day before is frozen.">
        12:00 the next day
      </SettingRow>
    </Card>
  );
}

/** Why nothing was downloaded. */
function exportFailed(error: Error): string {
  if (error instanceof UnreachableError) {
    return "The server didn't answer, so nothing was downloaded.";
  }
  const failed = "The export couldn't be made.";
  // Only the server's own message is a sentence for John.
  return error instanceof HttpError ? `${failed} ${error.message}` : failed;
}

/**
 * What John can set, and how his data is. The look is this device's own, and
 * other settings are saved on the server.
 */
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
        <DaysAndWeeksCard />
        <DataCard />
      </CardStack>
    </>
  );
}

/** John's data to take out, that it is safe, and that this device reaches it. */
function DataCard() {
  const { now } = useNow();
  const { lastBackupAt } = useSuspenseQuery(backupQueries.last()).data;
  const exportData = useExportData();

  return (
    <Card title="Data">
      {exportData.error ? (
        <CardBody>
          <ErrorMessage>{exportFailed(exportData.error)}</ErrorMessage>
        </CardBody>
      ) : null}
      <SettingRow name="Export" caption="Everything in Enzo as one JSON file.">
        <Button disabled={exportData.isPending} onClick={() => exportData.mutate()}>
          <Download />
          Export data
        </Button>
      </SettingRow>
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
