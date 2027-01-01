import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Tabs } from "./Tabs.tsx";

function ModeExample() {
  const [mode, setMode] = useState("dark");
  return (
    <Tabs
      label="Mode"
      options={[
        { value: "dark", label: "Dark" },
        { value: "light", label: "Light" },
      ]}
      value={mode}
      onValueChange={setMode}
    />
  );
}

function PeriodExample() {
  const [period, setPeriod] = useState("daily");
  return (
    <Tabs
      label="Period"
      options={[
        { value: "daily", label: "Daily" },
        { value: "weekly", label: "Weekly" },
        { value: "monthly", label: "Monthly" },
        { value: "quarterly", label: "Quarterly" },
      ]}
      value={period}
      onValueChange={setPeriod}
    />
  );
}

export const tabsGallery: GalleryEntry = {
  name: "Tabs",
  summary:
    "Switches between two to four views or looks that all show at once. One is always picked.",
  examples: [
    { label: "Two choices", render: () => <ModeExample /> },
    { label: "Four choices", render: () => <PeriodExample /> },
  ],
};
