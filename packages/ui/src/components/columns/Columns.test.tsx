import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Columns } from "./Columns.tsx";

/** The class names of the wrapper, the main column and the side column, in the order they render. */
function renderClasses(keepSide?: boolean) {
  const html = renderToStaticMarkup(
    <Columns side="This week" keepSide={keepSide}>
      Tasks
    </Columns>,
  );
  const match = html.match(
    /^<div[^>]* class="([^"]*)"><div class="([^"]*)">Tasks<\/div><aside class="([^"]*)">This week<\/aside><\/div>$/,
  );
  const [wrapper = [], main = [], side = []] = (match ?? [])
    .slice(1)
    .map((names) => names.split(" "));
  return { wrapper, main, side };
}

describe("Columns", () => {
  it.each([
    { given: "by default", keepSide: undefined },
    { given: "with keepSide", keepSide: true },
  ])(
    "puts the side after the main column, and wraps it below when both don't fit, $given",
    ({ keepSide }) => {
      const { wrapper, main, side } = renderClasses(keepSide);
      expect(wrapper).toEqual(expect.arrayContaining(["flex", "flex-wrap"]));
      expect(main).toEqual(expect.arrayContaining(["grow-999", "basis-130"]));
      expect(side).toEqual(expect.arrayContaining(["grow", "basis-75"]));
    },
  );

  it("drops the side column on the phone and gives the main one the full width", () => {
    const { main, side } = renderClasses();
    expect(side).toEqual(expect.arrayContaining(["hidden", "md:flex"]));
    expect(side).not.toContain("flex");
    expect(main).toContain("min-w-0");
    expect(main).not.toContain("hidden");
  });

  it("has the main column alone when there is nothing for the side", () => {
    const html = renderToStaticMarkup(<Columns>Tasks</Columns>);
    const [, main] = html.match(/^<div[^>]*><div class="([^"]*)">Tasks<\/div><\/div>$/) ?? [];
    expect(main?.split(" ")).toEqual(expect.arrayContaining(["flex-col", "gap-4"]));
  });

  it("keeps the side column on the phone with keepSide", () => {
    const { side } = renderClasses(true);
    expect(side).toEqual(expect.arrayContaining(["flex", "min-w-0"]));
    expect(side).not.toContain("hidden");
    expect(side).not.toContain("md:flex");
  });
});
