import type { GalleryEntry } from "../../gallery/entry.ts";
import { RunningMark, StatusLabel } from "./StatusLabel.tsx";

export const statusLabelGallery: GalleryEntry = {
  name: "StatusLabel",
  summary:
    "Says what state a goal, a deliverable, the connection, John's data, the time clock or a work session is in, by an icon and its word.",
  examples: [
    {
      label: "Goal",
      render: () => (
        <>
          <StatusLabel status="active" />
          <StatusLabel status="on-pace" />
          <StatusLabel status="off-pace" />
          <StatusLabel status="achieved" />
          <StatusLabel status="missed" />
          <StatusLabel status="dropped" />
        </>
      ),
    },
    {
      label: "Deliverable",
      render: () => (
        <>
          <StatusLabel status="upcoming" />
          <StatusLabel status="in-progress" />
          <StatusLabel status="overdue" />
          <StatusLabel status="finished" />
        </>
      ),
    },
    {
      label: "Connection",
      render: () => <StatusLabel status="connected" />,
    },
    {
      label: "Data",
      render: () => <StatusLabel status="not-shared" />,
    },
    {
      label: "Work session",
      render: () => (
        <>
          <StatusLabel status="clocked-in" />
          <StatusLabel status="running" />
        </>
      ),
    },
    {
      label: "With a detail",
      render: () => <StatusLabel status="finished" detail="2 Jan" />,
    },
    {
      label: "The ring alone",
      render: () => <RunningMark />,
    },
  ],
};
