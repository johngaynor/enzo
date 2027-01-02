import { Pencil } from "lucide-react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { List } from "../list-row/ListRow.tsx";
import { Menu } from "../menu/Menu.tsx";
import { LevelRow, type LevelRowProps } from "./LevelRow.tsx";

type CheckIn = Pick<LevelRowProps, "time" | "level" | "lines">;

const day: CheckIn[] = [
  { time: "16:45", level: 5 },
  {
    time: "14:20",
    level: 3,
    lines: ["Adding: Work", "Relieving: Training", "Short walk after lunch."],
  },
  { time: "11:30", level: 4, lines: ["Adding: Work, Sleep", "Back-to-back calls all morning."] },
  { time: "07:15", level: 2, lines: ["Relieving: Training, Sleep"] },
  { time: "06:30", level: 1 },
];

const withLongLine: CheckIn[] = [
  {
    time: "11:30",
    level: 4,
    lines: [
      "Adding: Work, Sleep",
      "Back-to-back calls all morning, then the budget review ran an hour over and lunch was at the desk.",
    ],
  },
  { time: "07:15", level: 2, lines: ["Relieving: Training, Sleep"] },
];

/** The menu of one check-in, which a screen brings. */
function CheckInMenu({ time }: { time: string }) {
  return (
    <Menu
      label={`Open the menu for the check-in at ${time}`}
      items={[
        { label: "Edit check-in", icon: <Pencil />, onSelect: () => {} },
        { label: "Delete check-in", destructive: true, onSelect: () => {} },
      ]}
    />
  );
}

function CheckIns({ checkIns, menus = false }: { checkIns: CheckIn[]; menus?: boolean }) {
  return (
    <List>
      {checkIns.map((checkIn) => (
        <LevelRow
          key={checkIn.time}
          label="Stress"
          {...checkIn}
          after={menus ? <CheckInMenu time={checkIn.time} /> : undefined}
        />
      ))}
    </List>
  );
}

export const levelRowGallery: GalleryEntry = {
  name: "LevelRow",
  summary: "One rated entry in a list: when it was, how high it was rated, and a few words on it.",
  examples: [
    {
      label: "With a menu",
      render: () => (
        <div className="w-full">
          <CheckIns checkIns={day} menus />
        </div>
      ),
    },
    {
      label: "Without a menu",
      render: () => (
        <div className="w-full">
          <CheckIns checkIns={day} />
        </div>
      ),
    },
    {
      label: "Long line",
      render: () => (
        <div className="w-full max-w-sm">
          <CheckIns checkIns={withLongLine} menus />
        </div>
      ),
    },
  ],
};
