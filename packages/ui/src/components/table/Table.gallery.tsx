import type { GalleryEntry } from "../../gallery/entry.ts";
import { StatusLabel } from "../status-label/StatusLabel.tsx";
import { Table, type TableProps } from "./Table.tsx";

const goals: TableProps = {
  label: "Goals and how they stand",
  columns: ["Goal", "Progress", "Pace", "Target date"],
  rows: [
    {
      id: 1,
      cells: ["Run a half marathon", "2/5", <StatusLabel key="pace" status="on-pace" />, "28 Mar"],
    },
    {
      id: 2,
      cells: [
        "Finish the first draft of the book",
        "3/7",
        <StatusLabel key="pace" status="off-pace" />,
        "30 Apr",
      ],
    },
    { id: 3, cells: ["Plant the garden", "–", "–", "31 May"] },
  ],
  empty: "– No goals",
};

export const tableGallery: GalleryEntry = {
  name: "Table",
  summary: "Rows of facts to read, such as how each goal stands, under a heading for each column.",
  examples: [
    {
      label: "With text and status labels",
      render: () => (
        <div className="w-full">
          <Table {...goals} />
        </div>
      ),
    },
    {
      label: "In a narrow place, where it scrolls sideways",
      render: () => (
        <div className="w-full max-w-80">
          <Table {...goals} />
        </div>
      ),
    },
    {
      label: "No rows",
      render: () => (
        <div className="w-full max-w-80">
          <Table {...goals} rows={[]} />
        </div>
      ),
    },
  ],
};
