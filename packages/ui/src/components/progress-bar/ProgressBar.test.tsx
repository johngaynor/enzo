import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProgressBar } from "./ProgressBar.tsx";

/** The opening tag of the part with this `data-slot`, and the text right after it. */
function part(html: string, slot: string) {
  const [, tag = "", text = ""] =
    html.match(new RegExp(`(<[^>]*data-slot="${slot}"[^>]*>)([^<]*)`)) ?? [];
  return { tag, text };
}

/** The class names of the part with this `data-slot`, each whole, so that `bg-mark-muted` isn't `bg-mark`. */
const classesOf = (html: string, slot: string) =>
  part(html, slot)
    .tag.match(/ class="([^"]*)"/)?.[1]
    ?.split(" ") ?? [];

describe("ProgressBar", () => {
  it.each([
    { done: 0, total: 3, width: "0%", count: "0 of 3" },
    { done: 2, total: 5, width: "40%", count: "2 of 5" },
    { done: 5, total: 5, width: "100%", count: "5 of 5" },
    { done: 0, total: 0, width: "0%", count: "0 of 0" },
    { done: 7, total: 5, width: "100%", count: "7 of 5" },
  ])("shows $count as a bar $width full, and says it", ({ done, total, width, count }) => {
    const html = renderToStaticMarkup(
      <ProgressBar done={done} total={total} label="Deliverables finished" />,
    );
    expect(part(html, "progress-bar-indicator").tag).toMatch(new RegExp(`[";]width:${width}[";]`));
    expect(part(html, "progress-bar-count").text).toBe(count);

    const root = part(html, "progress-bar").tag;
    expect(root).toContain('role="progressbar"');
    expect(root).toContain('aria-label="Deliverables finished"');
    expect(root).toContain(`aria-valuetext="${count}"`);
    expect(html).not.toContain("NaN");
  });

  it("shows its count at the working size in the normal colour, whatever text it sits in", () => {
    const html = renderToStaticMarkup(
      <ProgressBar done={2} total={5} label="Deliverables finished" />,
    );
    expect(part(html, "progress-bar-count").tag).toContain("text-ui font-medium text-foreground");
  });

  it("has no mark without a target, and takes the width it is given", () => {
    const html = renderToStaticMarkup(
      <ProgressBar done={2} total={5} label="Deliverables finished" />,
    );
    expect(html).not.toContain("progress-bar-target");
    expect(classesOf(html, "progress-bar-area")).toEqual(
      expect.arrayContaining(["min-w-12", "flex-1"]),
    );
  });

  it.each([
    { done: 32.5, target: 40, total: 50, width: "65%", left: "80%" },
    { done: 40, target: 40, total: 50, width: "80%", left: "80%" },
    { done: 41, target: 40, total: 50, width: "82%", left: "80%" },
    { done: 0, target: 40, total: 50, width: "0%", left: "80%" },
    { done: 60, target: 45, total: 50, width: "100%", left: "90%" },
  ])(
    "with $done of $target out of $total is $width full, marked at $left, in the same colours",
    ({ done, target, total, width, left }) => {
      const html = renderToStaticMarkup(
        <ProgressBar
          done={done}
          total={total}
          target={target}
          valueText={`${done}h of ${target}h`}
          label="Hours worked this week"
        />,
      );
      const fill = part(html, "progress-bar-indicator").tag;
      expect(fill).toMatch(new RegExp(`[";]width:${width}[";]`));
      expect(part(html, "progress-bar-target").tag).toContain(`style="left:${left}"`);
      // The mark comes after the track, which would clip it, and not inside it.
      expect(html).toMatch(
        /data-slot="progress-bar-indicator"[^>]*><\/div><\/div><span[^>]*data-slot="progress-bar-target"/,
      );
      // What `left` is measured from.
      expect(classesOf(html, "progress-bar-area")).toContain("relative");

      const plain = renderToStaticMarkup(
        <ProgressBar done={2} total={5} label="Deliverables finished" />,
      );
      expect(classesOf(html, "progress-bar-indicator")).toEqual(
        classesOf(plain, "progress-bar-indicator"),
      );
      expect(classesOf(html, "progress-bar-indicator")).toContain("bg-mark");
      expect(classesOf(html, "progress-bar-target").join(" ")).toBe(
        "absolute -inset-y-1 -ml-px w-0.5 rounded-full bg-tick",
      );
    },
  );

  it("with a target says the caller's words, and shows no count", () => {
    const html = renderToStaticMarkup(
      <ProgressBar
        done={41}
        total={50}
        target={40}
        valueText="41h 10m of 40h"
        label="Hours worked this week"
      />,
    );
    expect(part(html, "progress-bar").tag).toContain('aria-valuetext="41h 10m of 40h"');
    expect(html).not.toContain("progress-bar-count");
  });

  it("can't be written with a target or its words alone", () => {
    const hours = { done: 41, total: 50, label: "Hours worked this week" };
    // @ts-expect-error A target needs `valueText`. The type check fails here if that changes.
    expect(renderToStaticMarkup(<ProgressBar {...hours} target={40} />)).not.toBe("");
    // @ts-expect-error `valueText` needs a target.
    expect(renderToStaticMarkup(<ProgressBar {...hours} valueText="41h of 40h" />)).not.toBe("");
  });
});
