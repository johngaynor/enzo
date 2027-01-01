import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "../button/Button.tsx";
import { Dial } from "./Dial.tsx";

/** Each replay is a new dial, since the startup plays once. */
function Startup() {
  const [plays, setPlays] = useState(1);
  return (
    <>
      <Dial key={plays} startup className="size-12" />
      <Button onClick={() => setPlays(plays + 1)}>Replay</Button>
    </>
  );
}

export const dialGallery: GalleryEntry = {
  name: "Dial",
  summary: "Enzo's logo, which stands beside the word and revs once when the app opens.",
  examples: [
    { label: "At rest, 16px", render: () => <Dial className="size-4" /> },
    { label: "At rest, 24px", render: () => <Dial /> },
    { label: "At rest, 48px", render: () => <Dial className="size-12" /> },
    { label: "Startup", render: () => <Startup /> },
  ],
};
