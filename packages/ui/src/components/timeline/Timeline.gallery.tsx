import type { GalleryEntry } from "../../gallery/entry.ts";
import { StatusLabel } from "../status-label/StatusLabel.tsx";
import { Timeline, type TimelineProps } from "./Timeline.tsx";

type State = TimelineProps["rows"][number]["bars"][number]["state"];

/** A row with one bar, which has the row's name. */
const row = (name: string, state: State, start: string, end: string, movedFrom?: string) => ({
  id: name,
  name,
  status: <StatusLabel status={state} />,
  bars: [{ label: name, state, start, end, movedFrom }],
});

const quarter = {
  label: "Deliverables by date",
  heading: "Deliverables",
  from: "2027-01-01",
  to: "2027-03-31",
};

export const timelineGallery: GalleryEntry = {
  name: "Timeline",
  summary: "What runs when, as bars under a scale of months or weeks, with today marked.",
  examples: [
    {
      label: "A quarter",
      render: () => (
        <div className="w-full min-w-0">
          <Timeline
            {...quarter}
            today="2027-01-14"
            rows={[
              {
                ...row("Complete a 10-mile run", "in-progress", "2027-01-04", "2027-02-14"),
                name: <a href="#complete-a-10-mile-run">Complete a 10-mile run</a>,
              },
              row("Finish lessons 1 to 20", "overdue", "2027-01-02", "2027-01-10"),
              row("Buy race shoes", "finished", "2027-01-04", "2027-01-10"),
              row("Run a 15 km race", "upcoming", "2027-02-15", "2027-03-07"),
            ]}
          />
        </div>
      ),
    },
    {
      label: "A month, by week",
      render: () => (
        <div className="w-full min-w-0">
          <Timeline
            {...quarter}
            to="2027-01-31"
            scale="weeks"
            today="2027-01-14"
            rows={[
              row("Complete a 10-mile run", "in-progress", "2027-01-04", "2027-02-14"),
              row("Finish lessons 1 to 20", "overdue", "2027-01-02", "2027-01-10"),
              row("Buy race shoes", "finished", "2027-01-04", "2027-01-10"),
            ]}
          />
        </div>
      ),
    },
    {
      label: "Cut at the edges, and nothing in range",
      render: () => (
        <div className="w-full min-w-0">
          <Timeline
            {...quarter}
            today="2027-03-24"
            rows={[
              row("Build a 10 km base", "finished", "2026-12-07", "2027-01-03"),
              row("Chapter 6 draft", "in-progress", "2027-03-15", "2027-04-11"),
              row("Chapter 7 draft", "upcoming", "2027-04-12", "2027-05-09"),
            ]}
          />
        </div>
      ),
    },
    {
      label: "Moved due dates",
      render: () => (
        <div className="w-full min-w-0">
          <Timeline
            {...quarter}
            today="2027-01-14"
            rows={[
              row(
                "Complete a 10-mile run",
                "in-progress",
                "2027-01-04",
                "2027-02-14",
                "2027-02-07",
              ),
              row("Run a 15 km race", "upcoming", "2027-02-15", "2027-03-07", "2027-03-14"),
              row("Finish lessons 1 to 20", "overdue", "2027-01-02", "2027-01-10", "2027-01-06"),
              row("Buy race shoes", "finished", "2027-01-08", "2027-01-12", "2027-01-05"),
            ]}
          />
        </div>
      ),
    },
  ],
};
