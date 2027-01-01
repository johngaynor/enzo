import type { GalleryEntry } from "../../gallery/entry.ts";
import { Columns } from "./Columns.tsx";

export const columnsGallery: GalleryEntry = {
  name: "Columns",
  summary: "A main column, and a side column that the phone drops.",
  examples: [
    {
      label: "Main and side",
      render: () => (
        <div className="w-full">
          <Columns
            side={
              <>
                <div className="rounded-xl border p-4 text-ui">This week: 4 of 7 tasks done</div>
                <div className="rounded-xl border p-4 text-ui">Next: long run on Sat 16 Jan</div>
              </>
            }
          >
            <div className="rounded-xl border p-4 text-ui">Write 800 words of chapter 3</div>
            <div className="rounded-xl border p-4 text-ui">Run 5 miles easy</div>
          </Columns>
        </div>
      ),
    },
    {
      label: "Main alone",
      render: () => (
        <div className="w-full">
          <Columns>
            <div className="rounded-xl border p-4 text-ui">Spanish lesson 14</div>
            <div className="rounded-xl border p-4 text-ui">Call the dentist</div>
          </Columns>
        </div>
      ),
    },
  ],
};
