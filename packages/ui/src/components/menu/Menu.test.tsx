import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Menu } from "./Menu.tsx";

describe("Menu, closed", () => {
  it("is one ghost icon button, named by its label", () => {
    const html = renderToStaticMarkup(
      <Menu
        label="Open the menu for Run 6 miles"
        items={[{ label: "Delete task", destructive: true, onSelect: () => {} }]}
      />,
    );
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Open the menu for Run 6 miles"');
    expect(html).not.toContain("Delete task");
    expect(html.match(/<svg[^>]*>/g)).toEqual([expect.stringContaining('stroke-width="1.75"')]);

    const classes = html.match(/<button[^>]*\sclass="([^"]*)"/)?.[1]?.split(" ") ?? [];
    expect(classes).toEqual(expect.arrayContaining(["hover:bg-accent", "w-(--control-h)"]));
    // Each of these belongs to another variant of Button.
    for (const other of ["bg-secondary", "border-input", "text-destructive"]) {
      expect(classes).not.toContain(other);
    }
  });
});
