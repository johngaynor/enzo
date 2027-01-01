import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button, buttonVariants } from "./Button.tsx";

describe("Button", () => {
  it("renders its label", () => {
    expect(renderToStaticMarkup(<Button>Add task</Button>)).toContain("Add task");
  });

  it("doesn't submit a form unless asked to", () => {
    expect(renderToStaticMarkup(<Button>Add task</Button>)).toContain('type="button"');
    expect(renderToStaticMarkup(<Button type="submit">Save goal</Button>)).toContain(
      'type="submit"',
    );
  });

  it("is secondary unless told otherwise, so a screen has to choose its one primary", () => {
    expect(renderToStaticMarkup(<Button>Add task</Button>)).toContain("bg-secondary");
    expect(renderToStaticMarkup(<Button variant="primary">Add task</Button>)).toContain(
      "bg-primary",
    );
  });

  it("shows a delete as words in the destructive colour, never as a red fill", () => {
    const html = renderToStaticMarkup(<Button variant="destructive">Delete goal</Button>);
    expect(html).toContain("text-destructive");
    expect(html).not.toContain("bg-destructive");
  });

  it("takes its height from the density token", () => {
    expect(renderToStaticMarkup(<Button>Add task</Button>)).toContain("h-(--control-h)");
  });

  it("draws an icon as thin as the others, also in a link that looks like a button", () => {
    expect(buttonVariants({ variant: "ghost" }).split(" ")).toContain("[&_svg]:stroke-[1.75]");
  });

  it("can't be pressed when disabled", () => {
    expect(renderToStaticMarkup(<Button disabled>Add task</Button>)).toContain("disabled");
  });
});
