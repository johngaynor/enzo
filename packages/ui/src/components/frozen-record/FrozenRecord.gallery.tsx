import type { GalleryEntry } from "../../gallery/entry.ts";
import { Card, CardBody } from "../card/Card.tsx";
import { DayBars } from "../day-bars/DayBars.tsx";
import { FrozenMark, FrozenRecord, FrozenRecordTitle } from "./FrozenRecord.tsx";

/** A snapshot's heading in plain text. */
function Heading({ period, count, label }: { period: string; count: string; label: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{period}</span>
      <span className="text-2xl font-semibold">{count}</span>
      <span className="text-muted-foreground">{label}</span>
    </div>
  );
}

/** One section, with its title and what it heads. */
function TasksByDay() {
  return (
    <>
      <FrozenRecordTitle>Tasks by day</FrozenRecordTitle>
      <DayBars
        label="Tasks done out of tasks planned"
        days={[
          { day: "2027-01-04", done: 5, planned: 6 },
          { day: "2027-01-05", done: 5, planned: 5 },
          { day: "2027-01-06", done: 4, planned: 6 },
        ]}
      />
    </>
  );
}

export const frozenRecordGallery: GalleryEntry = {
  name: "FrozenRecord",
  summary: "A record that freezes, such as a snapshot, with a mark that says whether it has.",
  examples: [
    {
      label: "Frozen",
      render: () => (
        <div className="w-full">
          <FrozenRecord
            heading={
              <Heading period="Weekly snapshot · 4 to 10 Jan" count="31 of 38" label="tasks done" />
            }
            frozenAt="Mon 11 Jan, 12:00"
          >
            <p>Buy race shoes finished Fri 8 Jan.</p>
            <p>Complete a 10-mile run moved from 7 Feb to 14 Feb.</p>
          </FrozenRecord>
        </div>
      ),
    },
    {
      label: "Open",
      render: () => (
        <div className="w-full">
          <FrozenRecord
            heading={
              <Heading period="Daily snapshot · Tue 12 Jan" count="4 of 6" label="tasks done" />
            }
          >
            <p>Spanish lesson 14 carried over to Wed 13 Jan.</p>
          </FrozenRecord>
        </div>
      ),
    },
    {
      label: "Open, with the time it freezes",
      render: () => (
        <div className="w-full">
          <FrozenRecord
            heading={
              <Heading
                period="Monthly snapshot · January 2027"
                count="3 of 6"
                label="deliverables due this month are delivered"
              />
            }
            freezesAt="Mon 1 Feb, 12:00"
          >
            <p>Chapter 3 draft moved from 12 Jan to 19 Jan.</p>
          </FrozenRecord>
        </div>
      ),
    },
    {
      label: "A section with a title",
      render: () => (
        <div className="w-full">
          <FrozenRecord
            heading={
              <Heading period="Weekly snapshot · 4 to 10 Jan" count="14 of 17" label="tasks done" />
            }
            frozenAt="Mon 11 Jan, 12:00"
          >
            <TasksByDay />
          </FrozenRecord>
        </div>
      ),
    },
    {
      label: "Mark wrapped below the heading",
      render: () => (
        <div className="w-full max-w-64">
          <FrozenRecord
            heading={
              <Heading
                period="Monthly snapshot · January 2027"
                count="3 of 6"
                label="deliverables due this month are delivered"
              />
            }
            freezesAt="Mon 1 Feb, 12:00"
          >
            <p>Chapter 3 draft moved from 12 Jan to 19 Jan.</p>
          </FrozenRecord>
        </div>
      ),
    },
    {
      label: "The mark alone, in a card's caption",
      render: () => (
        <div className="w-full">
          <Card title="Wed 13 Jan so far" caption={<FrozenMark />}>
            <CardBody>
              <p>3 of 6 tasks done.</p>
            </CardBody>
          </Card>
        </div>
      ),
    },
  ],
};
