import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FactColumns, FactList } from "./FactList.tsx";

describe("FactList", () => {
  const done = [
    { id: 1, name: "Run 5 miles", detail: "Complete a 10-mile run" },
    { id: 2, name: "Back up the laptop" },
    { id: 3, name: "Send the race entry form", detail: "" },
  ];

  it("shows each name under the title, with its detail only where it has one", () => {
    const html = renderToStaticMarkup(
      <FactList title="Done" facts={done} empty="– No tasks done" />,
    );
    expect(html.replace(/ (class|data-slot)="[^"]*"/g, "")).toBe(
      "<div><h2>Done</h2><ul>" +
        "<li><span>Run 5 miles</span><span>Complete a 10-mile run</span></li>" +
        "<li><span>Back up the laptop</span></li>" +
        "<li><span>Send the race entry form</span></li>" +
        "</ul></div>",
    );
  });

  it("has a hairline between the rows, and the detail muted at the right", () => {
    const html = renderToStaticMarkup(
      <FactList title="Done" facts={done} empty="– No tasks done" />,
    );
    expect(html.match(/<ul class="([^"]*)"/)?.[1]?.split(" ")).toContain("divide-y");
    expect(html.match(/<span class="([^"]*)">Complete/)?.[1]?.split(" ")).toEqual(
      expect.arrayContaining(["text-right", "text-muted-foreground"]),
    );
  });

  it("has a muted sentence in place of the list when there are no facts", () => {
    const html = renderToStaticMarkup(<FactList title="Done" facts={[]} empty="– No tasks done" />);
    expect(html).toMatch(
      /<\/h2><p class="[^"]*text-muted-foreground[^"]*">– No tasks done<\/p><\/div>$/,
    );
    expect(html).not.toContain("<ul");
  });
});

describe("FactColumns", () => {
  it("has columns of at least 280px, or one as wide as there is room for", () => {
    const html = renderToStaticMarkup(<FactColumns>lists</FactColumns>);
    expect(html).toContain("grid-cols-[repeat(auto-fit,minmax(min(--spacing(70),100%),1fr))]");
  });
});
