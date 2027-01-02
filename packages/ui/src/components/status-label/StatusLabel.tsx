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
import { cn } from "../../lib/cn.ts";

type Status =
  | "active"
  | "on-pace"
  | "off-pace"
  | "upcoming"
  | "in-progress"
  | "overdue"
  | "finished"
  | "achieved"
  | "missed"
  | "dropped"
  | "connected"
  | "not-shared"
  | "clocked-in"
  | "running";

/** How each status looks. RULES.md says when to use each. */
const looks: Record<Status, { word: string; icon: LucideIcon | "ring"; color: string }> = {
  active: { word: "Active", icon: Circle, color: "text-muted-foreground" },
  "on-pace": { word: "On pace", icon: CircleCheck, color: "text-state-on-track" },
  "off-pace": { word: "Off pace", icon: TriangleAlert, color: "text-state-off-track" },
  upcoming: { word: "Upcoming", icon: Circle, color: "text-muted-foreground" },
  "in-progress": { word: "In progress", icon: "ring", color: "text-foreground" },
  overdue: { word: "Overdue", icon: TriangleAlert, color: "text-state-off-track" },
  finished: { word: "Finished", icon: Check, color: "text-state-done" },
  achieved: { word: "Achieved", icon: Check, color: "text-state-done" },
  missed: { word: "Missed", icon: X, color: "text-state-done" },
  dropped: { word: "Dropped", icon: Ban, color: "text-state-skipped" },
  connected: { word: "Connected", icon: CircleCheck, color: "text-success" },
  "not-shared": { word: "Not shared", icon: Lock, color: "text-muted-foreground" },
  "clocked-in": { word: "Clocked in", icon: "ring", color: "text-foreground" },
  running: { word: "Running", icon: "ring", color: "text-foreground" },
};

export type StatusLabelProps = {
  status: Status;
  /** A short fact after the word, such as "2 Jan" in "Finished 2 Jan". */
  detail?: string;
};

/**
 * The ring of a `StatusLabel` alone, for the `before` of a row whose title says what
 * it means. With its margin it takes the same 16px as an icon, so the words line up.
 */
export function RunningMark() {
  return (
    <span
      data-slot="running-mark"
      aria-hidden="true"
      className="m-0.5 size-3 shrink-0 rounded-full border-2 border-brand"
    />
  );
}

/** What state something is in, as an icon and its word. */
export function StatusLabel({ status, detail }: StatusLabelProps) {
  const { word, icon: Icon, color } = looks[status];
  return (
    <span
      data-slot="status-label"
      className={cn("inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium", color)}
    >
      {Icon === "ring" ? (
        <RunningMark />
      ) : (
        <Icon aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
      )}
      {detail ? `${word} ${detail}` : word}
    </span>
  );
}
