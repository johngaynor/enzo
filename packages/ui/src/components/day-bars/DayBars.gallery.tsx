import type { GalleryEntry } from "../../gallery/entry.ts";
import { DayBars, type DayBarsAmount, type DayBarsDay, type DayBarsProps } from "./DayBars.tsx";

const example = (
  name: string,
  {
    label = "Tasks done out of tasks planned",
    ...props
  }: Partial<DayBarsProps> & Pick<DayBarsProps, "days">,
) => ({
  label: name,
  render: () => (
    <div className="w-full">
      <DayBars label={label} {...props} />
    </div>
  ),
});

const finishedWeek: DayBarsDay[] = [
  { day: "2027-01-04", done: 5, planned: 6 },
  { day: "2027-01-05", done: 5, planned: 5 },
  { day: "2027-01-06", done: 4, planned: 6 },
  { day: "2027-01-07", done: 4, planned: 5 },
  { day: "2027-01-08", done: 5, planned: 6 },
  { day: "2027-01-09", done: 4, planned: 5 },
  { day: "2027-01-10", done: 4, planned: 5 },
];

const thisWeek: DayBarsDay[] = [
  { day: "2027-01-11", done: 5, planned: 6 },
  { day: "2027-01-12", done: 4, planned: 6 },
  { day: "2027-01-13", done: 3, planned: 6 },
  { day: "2027-01-14", done: 2, planned: 6 },
  { day: "2027-01-15", done: 0, planned: 3 },
  { day: "2027-01-16", done: 0, planned: 2 },
  { day: "2027-01-17", done: 0, planned: 1 },
];

const unevenWeek: DayBarsDay[] = [
  { day: "2027-01-18", done: 4, planned: 5 },
  { day: "2027-01-19", done: 7, planned: 5 },
  { day: "2027-01-20", done: 0, planned: 0 },
  { day: "2027-01-21", done: 3, planned: 5 },
  { day: "2027-01-22", done: 5, planned: 5 },
  { day: "2027-01-23", done: 2, planned: 4 },
  { day: "2027-01-24", done: 0, planned: 0 },
];

const workedWeek: DayBarsAmount[] = [
  { day: "2027-01-11", amount: 485, text: "8h 05" },
  { day: "2027-01-12", amount: 460, text: "7h 40" },
  { day: "2027-01-13", amount: 518, text: "8h 38" },
  { day: "2027-01-14", amount: 312, text: "5h 12" },
  { day: "2027-01-15", amount: 0, text: "0h 00" },
  { day: "2027-01-16", amount: 0, text: "0h 00" },
  { day: "2027-01-17", amount: 0, text: "0h 00" },
];

const worked = { label: "Hours worked", days: workedWeek, today: "2027-01-14" };

/** The months of a year, each with its amount and the unit that its text ends in. */
const savedYear = (unit: string): DayBarsAmount[] =>
  [24, 21, 28, 19, 31, 26, 22, 0, 30, 25, 18, 33].map((amount, index) => ({
    day: `2026-${String(index + 1).padStart(2, "0")}`,
    amount,
    text: `${amount}${unit}`,
  }));

export const dayBarsGallery: GalleryEntry = {
  name: "DayBars",
  summary:
    "The days of a week compared, each by what was done out of what was planned, or by one amount. Or the months of a year, each by one amount.",
  examples: [
    example("A finished week", { days: finishedWeek }),
    example("Today marked", { days: thisWeek, today: "2027-01-14" }),
    example("Small", { days: thisWeek, today: "2027-01-14", size: "small" }),
    example("An empty day and an overfull one", { days: unevenWeek, today: "2027-01-24" }),
    example("One series", worked),
    example("One series, small", { ...worked, size: "small" }),
    example("Twelve months", { label: "Savings rate", days: savedYear("%"), today: "2026-12" }),
    example("Twelve months, small, in percent", {
      label: "Savings rate in percent",
      days: savedYear(""),
      today: "2026-12",
      size: "small",
    }),
  ],
};
