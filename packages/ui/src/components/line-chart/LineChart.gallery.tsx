import type { GalleryEntry } from "../../gallery/entry.ts";
import { LineChart, type LineChartPeriod } from "./LineChart.tsx";

const scale = [
  { value: 80_000, label: "80k" },
  { value: 90_000, label: "90k" },
  { value: 100_000, label: "100k" },
  { value: 110_000, label: "110k" },
];

const fullYear: LineChartPeriod[] = [
  { label: "Jan", amount: 84_200, text: "$84,200.00" },
  { label: "Feb", amount: 86_000, text: "$86,000.00" },
  { label: "Mar", amount: 88_900, text: "$88,900.00" },
  { label: "Apr", amount: 90_100, text: "$90,100.00" },
  { label: "May", amount: 93_400, text: "$93,400.00" },
  { label: "Jun", amount: 95_000, text: "$95,000.00" },
  { label: "Jul", amount: 97_800, text: "$97,800.00" },
  { label: "Aug", amount: 99_100, text: "$99,100.00" },
  { label: "Sep", amount: 101_600, text: "$101,600.00" },
  { label: "Oct", amount: 104_300, text: "$104,300.00" },
  { label: "Nov", amount: 107_000, text: "$107,000.00" },
  { label: "Dec", amount: 109_694.47, text: "$109,694.47" },
];

const missingMonth = fullYear.map((period) =>
  period.label === "Jun" ? { label: period.label } : period,
);

/** From $84,000.00 in January to $108,200.00 in December, also for the missing month. */
const withTarget = missingMonth.map((period, index): LineChartPeriod => {
  const target = 84_000 + index * 2_200;
  return { ...period, target, targetText: `$${target.toLocaleString("en-US")}.00` };
});

const example = (name: string, periods: LineChartPeriod[], latestLabel?: string) => ({
  label: name,
  render: () => (
    <div className="w-full">
      <LineChart label="Net worth" periods={periods} scale={scale} latestLabel={latestLabel} />
    </div>
  ),
});

export const lineChartGallery: GalleryEntry = {
  name: "LineChart",
  summary: "One amount over time, such as net worth by month, as a line over a scale.",
  examples: [
    example("A full year", fullYear),
    example("A year with a missing month", missingMonth),
    example("A year with a target and a missing month", withTarget, "Latest finalised month"),
  ],
};
