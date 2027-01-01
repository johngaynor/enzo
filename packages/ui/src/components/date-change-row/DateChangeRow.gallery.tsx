import type { GalleryEntry } from "../../gallery/entry.ts";
import { List } from "../list-row/ListRow.tsx";
import { DateChangeRow } from "./DateChangeRow.tsx";

export const dateChangeRowGallery: GalleryEntry = {
  name: "DateChangeRow",
  summary: "One change of a date in a list: what moved, how far, and when it was changed.",
  examples: [
    {
      label: "To a later and an earlier date",
      render: () => (
        <div className="w-full max-w-80">
          <List>
            <DateChangeRow
              text="Target date moved from 14 Mar to 28 Mar."
              slip="+14 days"
              time="Changed 6 Dec 2026, 19:42"
            />
            <DateChangeRow
              text="Target date moved from 28 Mar to 21 Mar."
              slip="−7 days"
              time="Changed 9 Jan 2027, 08:14"
            />
          </List>
        </div>
      ),
    },
  ],
};
