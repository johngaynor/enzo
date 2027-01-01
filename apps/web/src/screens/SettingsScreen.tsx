import {
  Button,
  Card,
  CardBody,
  CardStack,
  Download,
  ErrorMessage,
  PageHeader,
  SettingRow,
  Tabs,
  type TabsOption,
} from "@enzo/ui";
import { useState } from "react";
import { useExportData } from "../api/export.ts";
import { HttpError, UnreachableError } from "../api/http.ts";
import { currentLook, type Density, type Mode, saveDensity, saveMode } from "../look.ts";

const modes: TabsOption<Mode>[] = [
  { value: "system", label: "System" },
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];

const densities: TabsOption<Density>[] = [
  { value: "compact", label: "Compact" },
  { value: "comfortable", label: "Comfortable" },
];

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
 * What John can set, and his data to take out. The look is this device's own,
 * so it never goes to the server.
 */
export function SettingsScreen() {
  const [look, setLook] = useState(currentLook);
  const exportData = useExportData();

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
        </Card>
      </CardStack>
    </>
  );
}
