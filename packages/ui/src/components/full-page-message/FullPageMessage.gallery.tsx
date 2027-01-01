import { WifiOff } from "lucide-react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "../button/Button.tsx";
import { FullPageMessage } from "./FullPageMessage.tsx";

export const fullPageMessageGallery: GalleryEntry = {
  name: "FullPageMessage",
  summary: "Fills the window, in place of the page layout, when no screen can be shown.",
  examples: [
    {
      label: "With everything",
      render: () => (
        <div className="w-full">
          <FullPageMessage
            icon={<WifiOff />}
            title="Can't reach the Mac Studio"
            action={<Button variant="primary">Try again</Button>}
            caption="Last tried 09:41"
          >
            Enzo's data lives there, so nothing is shown until it connects. Away from home, check
            that the private network is on.
          </FullPageMessage>
        </div>
      ),
    },
  ],
};
