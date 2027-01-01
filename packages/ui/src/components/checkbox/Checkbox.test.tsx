import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Checkbox } from "./Checkbox.tsx";

/** The opening tag of the box, which is what a keyboard and a screen reader meet. */
function boxOf(html: string) {
  return html.match(/<[^>]*role="checkbox"[^>]*>/)?.[0] ?? "";
}

/** The classes in an opening tag. */
function classesOf(tag: string | undefined) {
  return tag?.match(/class="([^"]*)"/)?.[1]?.split(" ") ?? [];
}

describe("Checkbox", () => {
  it("is named by its label, which only a screen reader hears", () => {
    const html = renderToStaticMarkup(<Checkbox label="Run 6 miles" />);
    const id = boxOf(html).match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`<span id="${id}" class="sr-only">Run 6 miles</span>`);
  });

  it("can't be written without a label", () => {
    // @ts-expect-error `label` is required, and the type check fails here if it stops being so.
    expect(boxOf(renderToStaticMarkup(<Checkbox />))).not.toBe("");
  });

  it.each([
    { props: {}, checked: false, disabled: false },
    { props: { checked: true }, checked: true, disabled: false },
    { props: { defaultChecked: true }, checked: true, disabled: false },
    { props: { disabled: true }, checked: false, disabled: true },
    { props: { disabled: true, defaultChecked: true }, checked: true, disabled: true },
  ])("with $props is checked: $checked, disabled: $disabled", ({ props, checked, disabled }) => {
    const html = renderToStaticMarkup(<Checkbox label="Run 6 miles" {...props} />);
    expect(boxOf(html)).toContain(`aria-checked="${checked}"`);
    expect(boxOf(html).includes('aria-disabled="true"')).toBe(disabled);
    // The tick is there only when it is checked.
    expect(html.includes("<svg")).toBe(checked);
  });

  it("is an input edge that fills with primary when checked, and never with brand", () => {
    const html = renderToStaticMarkup(<Checkbox label="Run 6 miles" defaultChecked />);
    expect(classesOf(boxOf(html))).toEqual(
      expect.arrayContaining([
        "rounded-sm",
        "border-input",
        "data-checked:border-primary",
        "data-checked:bg-primary",
      ]),
    );
    expect(html).not.toContain("brand");
  });

  it("is reached by keyboard and shows the focus ring around the box", () => {
    const box = boxOf(renderToStaticMarkup(<Checkbox label="Run 6 miles" />));
    expect(box).toContain('tabindex="0"');
    expect(classesOf(box)).toEqual(
      expect.arrayContaining(["outline-none", "focus-visible:ring-2", "focus-visible:ring-ring"]),
    );
  });

  it("keeps the box small inside a target that is big enough for a finger", () => {
    const html = renderToStaticMarkup(<Checkbox label="Run 6 miles" />);
    expect(classesOf(boxOf(html))).toEqual(
      expect.arrayContaining(["size-4", "pointer-coarse:size-5"]),
    );
    expect(classesOf(html.match(/<label[^>]*>/)?.[0])).toEqual(
      expect.arrayContaining(["pointer-coarse:min-h-11", "pointer-coarse:min-w-11"]),
    );
  });
});
