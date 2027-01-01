import type { SettingName } from "@enzo/shared";
import {
  Card,
  CardBody,
  CardStack,
  Checkbox,
  ErrorMessage,
  PageHeader,
  SettingRow,
  Tabs,
  type TabsOption,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { isSettingOn, settingQueries, useSetSetting } from "../api/settings.ts";
import { currentLook, type Density, type Mode, saveDensity, saveMode } from "../look.ts";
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

/** What John can set. The look is this device's own, and the rest is saved on the server. */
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
      </CardStack>
    </>
  );
}
