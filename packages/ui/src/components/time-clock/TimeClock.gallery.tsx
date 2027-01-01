import { Play, Square } from "lucide-react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "../button/Button.tsx";
import { Card } from "../card/Card.tsx";
import { StatusLabel } from "../status-label/StatusLabel.tsx";
import { TimeClock } from "./TimeClock.tsx";

const clockIn = (
  <Button variant="primary">
    <Play />
    Clock in
  </Button>
);

export const timeClockGallery: GalleryEntry = {
  name: "TimeClock",
  summary:
    "Shows whether a clock runs and the time on it, with the button that starts or stops it.",
  examples: [
    {
      label: "Running",
      render: () => (
        <Card className="w-full">
          <TimeClock
            status={<StatusLabel status="clocked-in" detail="since 13:05" />}
            value="1h 37m"
            label="this session · 5h 12m today"
            action={
              <Button variant="primary">
                <Square />
                Clock out
              </Button>
            }
          />
        </Card>
      ),
    },
    {
      label: "Stopped",
      render: () => (
        <Card className="w-full">
          <TimeClock
            status="Clocked out at 17:50"
            value="8h 20m"
            label="worked today, in 2 sessions"
            action={clockIn}
          />
        </Card>
      ),
    },
    {
      label: "Nothing yet",
      render: () => (
        <Card className="w-full">
          <TimeClock status="Not clocked in" value="–" label="no sessions today" action={clockIn} />
        </Card>
      ),
    },
  ],
};
