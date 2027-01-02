import {
  Activity,
  Camera,
  ChartNoAxesGantt,
  Clock,
  ListChecks,
  Settings2,
  Target,
} from "lucide-react";
import type { ComponentProps } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { PageLayout, type PageLayoutItem } from "./PageLayout.tsx";

/** Stands in for the router's link, which the web app passes. */
function GalleryLink({ href, children, ...props }: ComponentProps<"a">) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

const items: PageLayoutItem[] = [
  { id: "today", label: "Today", icon: <ListChecks />, link: <GalleryLink href="#today" /> },
  { id: "goals", label: "Goals", icon: <Target />, link: <GalleryLink href="#goals" /> },
  {
    id: "timeline",
    label: "Timeline",
    icon: <ChartNoAxesGantt />,
    link: <GalleryLink href="#timeline" />,
  },
  { id: "work", label: "Work", icon: <Clock />, link: <GalleryLink href="#work" /> },
  {
    id: "mentals",
    label: "Mentals",
    icon: <Activity />,
    link: <GalleryLink href="#mentals" />,
    railOnly: true,
  },
  {
    id: "snapshots",
    label: "Snapshots",
    icon: <Camera />,
    link: <GalleryLink href="#snapshots" />,
  },
];

const footItems: PageLayoutItem[] = [
  {
    id: "settings",
    label: "Settings",
    icon: <Settings2 />,
    link: <GalleryLink href="#settings" />,
  },
];

/** The layout at full width, around a made-up screen of two parts. */
function Example({ current, title, line }: { current?: string; title: string; line: string }) {
  return (
    <div className="w-full">
      <PageLayout items={items} footItems={footItems} current={current}>
        <p className="text-2xl font-semibold">{title}</p>
        <p className="text-ui">{line}</p>
      </PageLayout>
    </div>
  );
}

export const pageLayoutGallery: GalleryEntry = {
  name: "PageLayout",
  summary:
    "Puts the navigation around a screen: a rail from 768px wide, a tab bar and a top bar below it.",
  examples: [
    {
      label: "A main item is current",
      render: () => <Example current="today" title="Today" line="2 of 6 tasks done." />,
    },
    {
      label: "A foot item is current",
      render: () => (
        <Example
          current="settings"
          title="Settings"
          line="Snapshots freeze at 12:00 the next day."
        />
      ),
    },
    {
      label: "No item is current",
      render: () => <Example title="Page not found" line="Nothing is at this address." />,
    },
  ],
};
