import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StatusLabel } from "../status-label/StatusLabel.tsx";
import { TimeClock } from "./TimeClock.tsx";

const render = (status = <StatusLabel status="clocked-in" detail="since 13:05" />) =>
  renderToStaticMarkup(
    <TimeClock
      status={status}
      value="1h 37m"
      label="this session · 5h 12m today"
      action={<button type="button">Clock out</button>}
    />,
  );

/** The classes of the part with this `data-slot`. */
const classesOf = (html: string, slot: string) =>
  html.match(new RegExp(`data-slot="${slot}" class="([^"]*)"`))?.[1]?.split(" ");

describe("TimeClock", () => {
  it("shows the status, the large figure, its label and the button, in that order", () => {
    const html = render();
    expect(html.replace(/<[^>]*>/g, "|").match(/[^|]+/g)).toEqual([
      "Clocked in since 13:05",
      "1h 37m",
      "this session · 5h 12m today",
      "Clock out",
    ]);
    expect(html).toContain("text-display-sm");
  });

  it("shows a status in plain text small and muted", () => {
    const html = render(<>Not clocked in</>);
    expect(html).toContain(">Not clocked in</div>");
    expect(classesOf(html, "time-clock-status")).toEqual(
      expect.arrayContaining(["text-xs", "font-medium", "text-muted-foreground"]),
    );
  });

  it("puts the button at the other end, or under the text where both don't fit", () => {
    expect(classesOf(render(), "time-clock")).toEqual(
      expect.arrayContaining(["flex-wrap", "items-end", "justify-between"]),
    );
  });
});
