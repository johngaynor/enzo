import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "./Button.tsx";

describe("Button", () => {
  it("renders its label", () => {
    expect(renderToStaticMarkup(<Button>Add task</Button>)).toContain("Add task");
  });

  it("doesn't submit a form unless asked to", () => {
    expect(renderToStaticMarkup(<Button>Add task</Button>)).toContain('type="button"');
  });
});
