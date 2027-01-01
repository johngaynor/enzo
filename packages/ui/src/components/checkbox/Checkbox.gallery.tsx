import type { GalleryEntry } from "../../gallery/entry.ts";
import { Checkbox } from "./Checkbox.tsx";

export const checkboxGallery: GalleryEntry = {
  name: "Checkbox",
  summary: "Checks off a task or a deliverable, or turns a setting on.",
  examples: [
    {
      label: "Unchecked",
      render: () => <Checkbox label="Write 800 words of chapter 3" />,
    },
    {
      label: "Checked",
      render: () => <Checkbox label="Run 6 miles" defaultChecked />,
    },
    {
      label: "Disabled",
      render: () => (
        <>
          <Checkbox label="Call the dentist" disabled />
          <Checkbox label="Renew the passport" disabled defaultChecked />
        </>
      ),
    },
  ],
};
