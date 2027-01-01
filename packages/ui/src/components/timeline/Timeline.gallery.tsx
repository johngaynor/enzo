import type { ComponentProps } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { StatusLabel } from "../status-label/StatusLabel.tsx";
import { Timeline, type TimelineProps } from "./Timeline.tsx";

/** Stands in for the router's link, which the web app passes. */
function GalleryLink({ href, children, ...props }: ComponentProps<"a">) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

type State = NonNullable<TimelineProps["rows"][number]["bars"][number]["state"]>;

/** A row with one bar, which has the row's name. */
const row = (name: string, state: State, start: string, end: string, movedFrom?: string) => ({
  id: name,
  name,
  status: <StatusLabel status={state} />,
  bars: [{ label: name, state, start, end, movedFrom }],
});

/** A row under a group. */
const item = (...of: Parameters<typeof row>) => ({ ...row(...of), level: "item" as const });

/** A row that heads the ones under it, with a thin line from the quarter's start to its target. */
const group = (name: string, target: string) => ({
  id: name,
  name,
  status: <StatusLabel status="on-pace" />,
  level: "group" as const,
  target,
  bars: [{ label: name, start: quarter.from, end: target }],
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
                id: "Complete a 10-mile run",
                name: <a href="#complete-a-10-mile-run">Complete a 10-mile run</a>,
                status: <StatusLabel status="in-progress" />,
                bars: [
                  {
                    label: "Complete a 10-mile run",
                    state: "in-progress",
                    start: "2027-01-04",
                    end: "2027-02-14",
                    link: <GalleryLink href="#complete-a-10-mile-run" />,
                  },
                ],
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
      label: "Goals over their deliverables",
      render: () => (
        <div className="w-full min-w-0">
          <Timeline
            {...quarter}
            label="Goals and deliverables by date"
            heading="Goals and deliverables"
            today="2027-01-14"
            rows={[
              group("Run a half marathon", "2027-03-28"),
              item("Build a 10 km base", "finished", "2026-12-07", "2027-01-03"),
              item("Complete a 10-mile run", "in-progress", "2027-01-04", "2027-02-14"),
              item("Run a 15 km race", "upcoming", "2027-02-15", "2027-03-07"),
              group("Finish the first draft of the book", "2027-03-31"),
              item("Chapter 3 draft", "in-progress", "2027-01-04", "2027-01-19"),
              item("Chapter 4 draft", "upcoming", "2027-01-20", "2027-02-14"),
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
