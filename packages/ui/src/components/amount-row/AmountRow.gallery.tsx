import type { GalleryEntry } from "../../gallery/entry.ts";
import { DayBars } from "../day-bars/DayBars.tsx";
import { Figure } from "../figure/Figure.tsx";
import { FrozenRecord, FrozenRecordTitle } from "../frozen-record/FrozenRecord.tsx";
import { List } from "../list-row/ListRow.tsx";
import { ProgressBar } from "../progress-bar/ProgressBar.tsx";
import { AmountRow, type AmountRowProps } from "./AmountRow.tsx";

type WeekRowProps = Pick<AmountRowProps, "amount" | "dayBars"> & { week: string; hours: number };

/** A week's hours against a target of 40, as a screen brings them. */
function WeekRow({ week, hours, amount, dayBars }: WeekRowProps) {
  return (
    <AmountRow
      name={week}
      amount={amount}
      dayBars={dayBars}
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

/** The days of the 41 hours of a week in January 2027, by the dates of its days. */
function WeekDays({ dates }: { dates: string[] }) {
  const worked = [
    { amount: 510, text: "8h 30" },
    { amount: 495, text: "8h 15" },
    { amount: 480, text: "8h 00" },
    { amount: 525, text: "8h 45" },
    { amount: 450, text: "7h 30" },
  ];
  const none = { amount: 0, text: "0h 00" };
  const days = dates.map((date, index) => ({
    day: `2027-01-${date}`,
    ...(worked[index] ?? none),
  }));
  return <DayBars label="Hours worked" size="small" days={days} />;
}

/** One section of a record: a month's hours, over those of each week. */
function MonthWork() {
  return (
    <>
      <FrozenRecordTitle>Work</FrozenRecordTitle>
      <Figure value="88h 15m" label="worked this month" />
      <List>
        <AmountRow name="1 to 3 Jan" amount="6h 15m" />
        <WeekRow
          week="4 to 10 Jan"
          hours={41}
          amount="41h 00m of 40h"
          dayBars={<WeekDays dates={["04", "05", "06", "07", "08", "09", "10"]} />}
        />
        <AmountRow
          name="11 to 17 Jan"
          amount="41h 00m"
          dayBars={<WeekDays dates={["11", "12", "13", "14", "15", "16", "17"]} />}
        />
      </List>
    </>
  );
}

export const amountRowGallery: GalleryEntry = {
  name: "AmountRow",
  summary:
    "One amount in a list with its name, over a bar where it has a target, and day bars in a record.",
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
    {
      label: "In a record, with day bars",
      render: () => (
        <div className="w-full">
          <FrozenRecord
            heading={
              <Figure
                size="large"
                eyebrow="Monthly snapshot · January 2027"
                value="3 of 6"
                label="deliverables due this month are delivered"
              />
            }
            frozenAt="Mon 1 Feb, 12:00"
          >
            <MonthWork />
          </FrozenRecord>
        </div>
      ),
    },
  ],
};
