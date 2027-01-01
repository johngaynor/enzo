import type { GalleryEntry } from "../../gallery/entry.ts";
import { type Fact, FactColumns, FactList } from "./FactList.tsx";

const done: Fact[] = [
  { id: 1, name: "Run 5 miles", detail: "Complete a 10-mile run" },
  { id: 2, name: "Write 600 words of chapter 3", detail: "Chapter 3 draft" },
  { id: 3, name: "Back up the laptop" },
];

const moved: Fact[] = [
  { id: 4, name: "Spanish lesson 14", detail: "Carried over to Wed 13 Jan" },
  { id: 5, name: "Order a desk lamp", detail: "Moved to Thu 14 Jan" },
];

const slipped: Fact[] = [
  { id: 6, name: "Complete a 10-mile run", detail: "Due 7 Feb to 14 Feb", slip: "+7 days" },
  { id: 7, name: "Finish lessons 1 to 20", detail: "Became overdue Sun 10 Jan" },
];

export const factListGallery: GalleryEntry = {
  name: "FactList",
  summary: "A short list to read, such as the tasks done on a day, each with a detail beside it.",
  examples: [
    {
      label: "With and without a detail",
      render: () => (
        <div className="w-full max-w-80">
          <FactList title="Done" facts={done} empty="– No tasks done" />
        </div>
      ),
    },
    {
      label: "With a slip",
      render: () => (
        <div className="w-full max-w-80">
          <FactList title="Slipped" facts={slipped} empty="– No deliverables slipped" />
        </div>
      ),
    },
    {
      label: "No facts",
      render: () => (
        <div className="w-full max-w-80">
          <FactList title="Deliverables finished" facts={[]} empty="– No deliverables finished" />
        </div>
      ),
    },
    {
      label: "Three in columns",
      render: () => (
        <div className="w-full">
          <FactColumns>
            <FactList title="Done" facts={done} empty="– No tasks done" />
            <FactList
              title="Carried over or moved"
              facts={moved}
              empty="– No tasks carried over or moved"
            />
            <FactList title="Deliverables finished" facts={[]} empty="– No deliverables finished" />
          </FactColumns>
        </div>
      ),
    },
  ],
};
