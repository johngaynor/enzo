import type { GalleryEntry } from "../../gallery/entry.ts";
import { DayBars, type DayBarsDay, type DayBarsProps } from "./DayBars.tsx";

const example = (label: string, props: Omit<DayBarsProps, "label">) => ({
  label,
  render: () => (
    <div className="w-full">
      <DayBars label="Tasks done out of tasks planned" {...props} />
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

export const dayBarsGallery: GalleryEntry = {
  name: "DayBars",
  summary: "How much was done out of what was planned, as one bar per day.",
  examples: [
    example("A finished week", { days: finishedWeek }),
    example("Today marked", { days: thisWeek, today: "2027-01-14" }),
    example("Small", { days: thisWeek, today: "2027-01-14", size: "small" }),
    example("An empty day and an overfull one", { days: unevenWeek, today: "2027-01-24" }),
  ],
};
