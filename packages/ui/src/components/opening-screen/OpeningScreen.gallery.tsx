import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "../button/Button.tsx";
import { OpeningScreen } from "./OpeningScreen.tsx";

/** Each replay is a new opening, since the dial revs once. */
function Opening() {
  const [plays, setPlays] = useState(1);
  return (
    <>
      {/* `contain-paint` keeps the opening inside this frame, and not over the gallery. */}
      <div className="relative h-96 w-full contain-paint">
        <OpeningScreen key={plays} />
      </div>
      <Button onClick={() => setPlays(plays + 1)}>Replay</Button>
    </>
  );
}

export const openingScreenGallery: GalleryEntry = {
  name: "OpeningScreen",
  summary: "Covers the window while Enzo opens, until the dial has revved and the screen is ready.",
  examples: [{ label: "Opening", render: () => <Opening /> }],
};
