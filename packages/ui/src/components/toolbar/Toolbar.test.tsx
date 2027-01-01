import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Toolbar } from "./Toolbar.tsx";

describe("Toolbar", () => {
  it("sets its parts at the two ends of one line, in order, and wraps them", () => {
    const html = renderToStaticMarkup(
      <Toolbar>
        <span>Weekly</span>
        <span>Tue 12 Jan</span>
      </Toolbar>,
    );
    const [, classes = "", content] =
      html.match(/^<div data-slot="toolbar" class="([^"]*)">(.*)<\/div>$/) ?? [];
    expect(classes.split(" ")).toEqual(
      expect.arrayContaining(["flex", "flex-wrap", "items-center", "justify-between"]),
    );
    expect(content).toBe("<span>Weekly</span><span>Tue 12 Jan</span>");
  });
});
