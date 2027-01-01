import type { GalleryEntry } from "../../gallery/entry.ts";
import { Card, CardBody } from "../card/Card.tsx";
import { FrozenMark } from "../frozen-record/FrozenRecord.tsx";
import { CountList, type CountListCount } from "./CountList.tsx";

const counts: CountListCount[] = [
  { label: "Tasks planned", count: 6 },
  { label: "Tasks done", count: 3 },
  { label: "Carried over to Thu 14 Jan", count: 3 },
  { label: "Deliverables finished", count: 0 },
];

export const countListGallery: GalleryEntry = {
  name: "CountList",
  summary: "A few counts to read, such as how a day stands so far, each beside its label.",
  examples: [
    {
      label: "In a card, with a caption",
      render: () => (
        <div className="w-full max-w-80">
          <Card title="Wed 13 Jan so far" caption={<FrozenMark />}>
            <CardBody>
              <CountList counts={counts} caption="Freezes Thu 14 Jan, 12:00." />
            </CardBody>
          </Card>
        </div>
      ),
    },
    {
      label: "Without a caption",
      render: () => (
        <div className="w-full max-w-80">
          <CountList counts={counts} />
        </div>
      ),
    },
  ],
};
