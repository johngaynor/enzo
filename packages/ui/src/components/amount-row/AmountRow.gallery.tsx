import type { GalleryEntry } from "../../gallery/entry.ts";
import { List } from "../list-row/ListRow.tsx";
import { ProgressBar } from "../progress-bar/ProgressBar.tsx";
import { AmountRow } from "./AmountRow.tsx";

/** A week's hours against a target of 40, as a screen brings them. */
function WeekRow({ week, hours, amount }: { week: string; hours: number; amount: string }) {
  return (
    <AmountRow
      name={week}
      amount={amount}
      bar={
        <ProgressBar
          label={`Hours worked, ${week}`}
          done={hours}
          total={50}
          target={40}
          valueText={amount}
        />
      }
    />
  );
}

export const amountRowGallery: GalleryEntry = {
  name: "AmountRow",
  summary: "One amount in a list with its name, over a bar where it has a target.",
  examples: [
    {
      label: "Over, under, nothing done, and no target",
      render: () => (
        <div className="w-full max-w-80">
          <List>
            <WeekRow week="4 to 10 Jan" hours={41} amount="41h 00m of 40h" />
            <WeekRow week="28 Dec 2026 to 3 Jan" hours={22.5} amount="22h 30m of 40h" />
            <WeekRow week="21 to 27 Dec 2026" hours={0} amount="0h 00m of 40h" />
            <AmountRow name="14 to 20 Dec 2026" amount="38h 05m" />
            <AmountRow name="7 to 13 Dec 2026" amount="–" />
          </List>
        </div>
      ),
    },
  ],
};
