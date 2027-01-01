import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CountList } from "./CountList.tsx";

describe("CountList", () => {
  const counts = [
    { label: "Tasks planned", count: 6 },
    { label: "Deliverables finished", count: 0 },
  ];

  it("shows each label before its count, with an en dash for 0, and the caption under them", () => {
    const html = renderToStaticMarkup(
      <CountList counts={counts} caption="Freezes Thu 14 Jan, 12:00." />,
    );
    expect(html.replace(/ (class|data-slot)="[^"]*"/g, "")).toBe(
      "<div><ul>" +
        "<li><span>Tasks planned</span><span>6</span></li>" +
        "<li><span>Deliverables finished</span><span>–</span></li>" +
        "</ul><p>Freezes Thu 14 Jan, 12:00.</p></div>",
    );
  });

  it("has nothing under the counts without a caption", () => {
    const html = renderToStaticMarkup(<CountList counts={counts} />);
    expect(html).toMatch(/<\/ul><\/div>$/);
  });

  it("has a hairline between the rows, and mutes the label but not the count", () => {
    const html = renderToStaticMarkup(<CountList counts={counts} />);
    const classesOf = (pattern: RegExp) => html.match(pattern)?.[1]?.split(" ");
    expect(classesOf(/<ul class="([^"]*)"/)).toContain("divide-y");
    expect(classesOf(/<span class="([^"]*)">Tasks planned/)).toContain("text-muted-foreground");
    const count = classesOf(/<span class="([^"]*)">6/);
    expect(count).toContain("whitespace-nowrap");
    expect(count).not.toContain("text-muted-foreground");
  });
});
