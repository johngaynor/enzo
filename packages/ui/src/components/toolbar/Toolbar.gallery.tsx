import { type ComponentProps, type ReactNode, useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Stepper } from "../stepper/Stepper.tsx";
import { Tabs } from "../tabs/Tabs.tsx";
import { Toolbar } from "./Toolbar.tsx";

/** Stands in for the router's link, which the web app passes. */
function GalleryLink({ href, children, ...props }: ComponentProps<"a">) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

function PeriodExample({ initial, children }: { initial: string; children?: ReactNode }) {
  const [period, setPeriod] = useState(initial);
  return (
    <div className="w-full">
      <Toolbar>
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
        {children}
      </Toolbar>
    </div>
  );
}

export const toolbarGallery: GalleryEntry = {
  name: "Toolbar",
  summary: "The line under a screen's header that picks what the screen shows.",
  examples: [
    {
      label: "Tabs and a stepper",
      render: () => (
        <PeriodExample initial="daily">
          <Stepper
            value="Tue 12 Jan"
            before={{ label: "Show the day before", link: <GalleryLink href="#day-before" /> }}
            after={{ label: "Show the day after", link: <GalleryLink href="#day-after" /> }}
          />
        </PeriodExample>
      ),
    },
    { label: "Tabs alone", render: () => <PeriodExample initial="weekly" /> },
  ],
};
