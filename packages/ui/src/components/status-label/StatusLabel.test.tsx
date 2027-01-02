import {
  Ban,
  Check,
  Circle,
  CircleCheck,
  Lock,
  type LucideIcon,
  TriangleAlert,
  X,
} from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { RunningMark, StatusLabel, type StatusLabelProps } from "./StatusLabel.tsx";

type Row = {
  status: StatusLabelProps["status"];
  word: string;
  /** None for a status that has a ring. */
  icon: LucideIcon | null;
  color: string;
};

const rows: Row[] = [
  { status: "active", word: "Active", icon: Circle, color: "text-muted-foreground" },
  { status: "on-pace", word: "On pace", icon: CircleCheck, color: "text-state-on-track" },
  { status: "off-pace", word: "Off pace", icon: TriangleAlert, color: "text-state-off-track" },
  { status: "upcoming", word: "Upcoming", icon: Circle, color: "text-muted-foreground" },
  { status: "in-progress", word: "In progress", icon: null, color: "text-foreground" },
  { status: "overdue", word: "Overdue", icon: TriangleAlert, color: "text-state-off-track" },
  { status: "finished", word: "Finished", icon: Check, color: "text-state-done" },
  { status: "achieved", word: "Achieved", icon: Check, color: "text-state-done" },
  { status: "missed", word: "Missed", icon: X, color: "text-state-done" },
  { status: "dropped", word: "Dropped", icon: Ban, color: "text-state-skipped" },
  { status: "connected", word: "Connected", icon: CircleCheck, color: "text-success" },
  { status: "not-shared", word: "Not shared", icon: Lock, color: "text-muted-foreground" },
  { status: "clocked-in", word: "Clocked in", icon: null, color: "text-foreground" },
  { status: "running", word: "Running", icon: null, color: "text-foreground" },
];

/** The words in some HTML, without its tags. */
const textOf = (html: string) => html.replace(/<[^>]*>/g, "");

/** The shapes an icon draws, whatever size, stroke or class its `<svg>` has. */
function shapesOf(Icon: LucideIcon): string {
  const html = renderToStaticMarkup(<Icon />);
  return html.slice(html.indexOf(">"));
}

describe("StatusLabel", () => {
  it.each(rows)("shows $status as its icon and its word", ({ status, word, icon, color }) => {
    const html = renderToStaticMarkup(<StatusLabel status={status} />);
    expect(textOf(html)).toBe(word);
    expect(html.match(/class="([^"]*)"/)?.[1]?.split(" ")).toContain(color);
    expect(html).not.toContain("destructive");
    expect(html).not.toContain("text-brand");
    // A screen reader hears the word alone.
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(1);
    if (icon) expect(html).toContain(shapesOf(icon));
  });

  it.each(["in-progress", "clocked-in", "running"] as const)(
    "marks %s with a brand ring in place of an icon",
    (status) => {
      const html = renderToStaticMarkup(<StatusLabel status={status} />);
      expect(html).not.toContain("<svg");
      expect(html).toContain("border-brand");
    },
  );

  it("shows a detail after the word", () => {
    const html = renderToStaticMarkup(<StatusLabel status="finished" detail="2 Jan" />);
    expect(textOf(html)).toBe("Finished 2 Jan");
  });

  it("has every status in the gallery, and one with a detail", () => {
    const slot = '<span data-slot="status-label"';
    const examples = entries.find((entry) => entry.name === "StatusLabel")?.examples ?? [];
    const labels = examples.flatMap((example) =>
      renderToStaticMarkup(example.render())
        .split(slot)
        .slice(1)
        .map((rest) => textOf(slot + rest)),
    );
    expect(labels.sort()).toEqual([...rows.map((row) => row.word), "Finished 2 Jan"].sort());
  });
});

describe("RunningMark", () => {
  it("is the brand ring of a status label, which a screen reader doesn't hear", () => {
    const html = renderToStaticMarkup(<RunningMark />);
    expect(html).toMatch(/^<span [^>]*aria-hidden="true"[^>]*><\/span>$/);
    expect(html).toContain("border-brand");
    expect(renderToStaticMarkup(<StatusLabel status="clocked-in" />)).toContain(html);
  });
});
