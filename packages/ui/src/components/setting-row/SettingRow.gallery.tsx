import { Download, Trash2 } from "lucide-react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "../button/Button.tsx";
import { Card, CardBody } from "../card/Card.tsx";
import { Checkbox } from "../checkbox/Checkbox.tsx";
import { List, ListRow } from "../list-row/ListRow.tsx";
import { QuickAdd } from "../quick-add/QuickAdd.tsx";
import { StatusLabel } from "../status-label/StatusLabel.tsx";
import { TextField } from "../text-field/TextField.tsx";
import { SettingCount, SettingRow, SettingTime, SettingValue } from "./SettingRow.tsx";

/** A long name, which the row shows and its checkbox takes as its label. */
const carriedOver =
  "Show how many times a task has carried over from one day to the next, beside its name on the Today screen";

export const settingRowGallery: GalleryEntry = {
  name: "SettingRow",
  summary: "One setting: its name and caption, with its control on the right.",
  examples: [
    {
      label: "Rows",
      render: () => (
        <div className="w-full">
          <Card title="Data and days">
            <SettingRow name="Export" caption="Everything in Enzo as one JSON file.">
              <Button>
                <Download />
                Export data
              </Button>
            </SettingRow>
            <SettingRow name="Connection" caption="This device reaches Enzo on the Mac Studio.">
              <StatusLabel status="connected" />
            </SettingRow>
            <SettingRow
              name="A day stays open until"
              caption="After this time the day before is frozen."
            >
              12:00 the next day
            </SettingRow>
            <SettingRow
              name="Backups"
              caption="Saved on the Mac Studio each night. The last 30 are kept."
            >
              <SettingTime>Last backup Thu 14 Jan, 02:00</SettingTime>
            </SettingRow>
            <SettingRow name={carriedOver} caption="A small plain number beside the task.">
              <Checkbox label={carriedOver} defaultChecked />
            </SettingRow>
          </Card>
        </div>
      ),
    },
    {
      label: "A list under its row, and a field that adds to it",
      render: () => (
        <div className="w-full">
          <Card title="Mentals">
            <SettingRow name="Stress contributors" caption="One list serves both sides.">
              <SettingCount>2 in the list</SettingCount>
            </SettingRow>
            <List>
              <ListRow title="Work" />
              <ListRow title="Training" />
            </List>
            <CardBody>
              <QuickAdd
                label="New contributor"
                placeholder="Add a contributor"
                submitLabel="Add contributor"
                submitVariant="secondary"
                value=""
                onValueChange={() => {}}
                onSubmit={() => {}}
              />
            </CardBody>
            <SettingRow name="Kept on the Mac Studio">
              <StatusLabel status="not-shared" />
            </SettingRow>
          </Card>
        </div>
      ),
    },
    {
      label: "A secret, and one with an error",
      render: () => (
        <div className="w-full">
          <Card title="AI">
            <SettingRow name="Anthropic key" caption="Kept on the Mac Studio.">
              <SettingValue>Set</SettingValue>
              <TextField label="Anthropic key" hideLabel type="password" autoComplete="off" />
              <Button>Save key</Button>
              <Button variant="destructive">
                <Trash2 />
                Remove key
              </Button>
            </SettingRow>
            <SettingRow name="Spare key" caption="Saved on the Mac Studio.">
              <SettingValue>Not set</SettingValue>
              <TextField
                label="Spare key"
                hideLabel
                type="password"
                autoComplete="off"
                defaultValue="made up"
                error="Enter the key as one run of letters, digits and signs, with no spaces."
              />
              <Button>Save key</Button>
            </SettingRow>
          </Card>
        </div>
      ),
    },
    {
      label: "Control below the text",
      render: () => (
        <div className="w-full max-w-sm">
          <Card title="Data">
            <SettingRow
              name="Export every goal, deliverable, task and snapshot"
              caption="Everything in Enzo as one JSON file."
            >
              <Button>
                <Download />
                Export data
              </Button>
            </SettingRow>
          </Card>
        </div>
      ),
    },
  ],
};
