import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { ChatProposal, type ChatProposalProps } from "./ChatProposal.tsx";

const physio = { id: 1, text: 'Add the task "Book the physio" on Wed 6 Jan' };
const shoes = { id: 2, text: 'Add the task "Buy running shoes" with no day' };

const render = (props: Partial<ChatProposalProps> = {}) =>
  renderToStaticMarkup(
    <ChatProposal changes={[physio]} onConfirm={() => {}} onCancel={() => {}} {...props} />,
  );

/** Each button, as its text, which an icon may stand before, and whether it is disabled. */
const buttonsOf = (html: string) =>
  [...html.matchAll(/<button\b([^>]*)>(?:<svg\b.*?<\/svg>)?([^<]*)<\/button>/g)].map(
    ([, attributes = "", text]) => ({ text, disabled: / disabled=/.test(attributes) }),
  );

describe("ChatProposal", () => {
  it("lists each change in order, parted by hairlines", () => {
    const html = render({ changes: [physio, shoes] });
    const list = html.match(/<ul aria-label="Proposed changes" class="([^"]*)">(.*)<\/ul>/);
    expect(list?.[1]?.split(" ")).toEqual(expect.arrayContaining(["divide-y", "border-y"]));
    const items = [...(list?.[2] ?? "").matchAll(/<li[^>]*>([^<]*)<\/li>/g)];
    expect(items.map(([, text]) => text?.replaceAll("&quot;", '"'))).toEqual([
      physio.text,
      shoes.text,
    ]);
  });

  it("has both buttons while it waits, which are disabled while it is busy", () => {
    expect(buttonsOf(render())).toEqual([
      { text: "Confirm", disabled: false },
      { text: "Cancel", disabled: false },
    ]);
    expect(buttonsOf(render({ busy: true }))).toEqual([
      { text: "Confirm", disabled: true },
      { text: "Cancel", disabled: true },
    ]);
  });

  it("has the bin and the destructive colour on Confirm, and only there, when it deletes", () => {
    const html = render({ destructive: true });
    const [confirm, cancel] = [...html.matchAll(/<button\b.*?<\/button>/g)].map(([each]) => each);
    expect(buttonsOf(html).map(({ text }) => text)).toEqual(["Confirm", "Cancel"]);
    expect(confirm).toMatch(/\btext-destructive\b.*<svg[^>]*aria-hidden="true"/);
    expect(cancel).not.toMatch(/\btext-destructive\b|<svg/);
    expect(render()).not.toMatch(/\btext-destructive\b|<svg/);
  });

  it("says what became of it in place of the buttons", () => {
    const html = render({ outcome: "Confirmed" });
    expect(buttonsOf(html)).toEqual([]);
    expect(html).toMatch(
      /<\/ul><div[^>]*><p data-slot="chat-proposal-outcome" class="text-muted-foreground">Confirmed<\/p><\/div><\/div>$/,
    );
  });

  it("has Undo beside what became of it when that can be undone, disabled while it is busy", () => {
    const undoable = { outcome: "Confirmed", onUndo: () => {} };
    expect(render(undoable)).toMatch(/Confirmed<\/p><button/);
    expect(buttonsOf(render(undoable))).toEqual([{ text: "Undo", disabled: false }]);
    expect(buttonsOf(render({ ...undoable, busy: true }))).toEqual([
      { text: "Undo", disabled: true },
    ]);
  });

  it("says last why it couldn't be done, and announces that", () => {
    const html = render({ error: "That day is frozen." });
    expect(buttonsOf(html)).toHaveLength(2);
    expect(html).toMatch(/<\/div><p[^>]*role="alert"[^>]*>.*That day is frozen\.<\/p><\/div>$/);
    expect(render()).not.toContain('role="alert"');
  });

  it("has its examples in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "ChatProposal")?.examples ?? [];
    const shown = examples.map(({ label, render }) => {
      const html = renderToStaticMarkup(render());
      return {
        label,
        changes: html.split("</li>").length - 1,
        disabled: buttonsOf(html).map(({ disabled }) => disabled),
        outcome: html.match(/chat-proposal-outcome"[^>]*>([^<]*)/)?.[1],
        error: html.includes('role="alert"'),
      };
    });
    const waits = { disabled: [false, false], outcome: undefined, error: false };
    expect(shown).toEqual([
      { label: "Waiting", changes: 1, ...waits },
      { label: "Several changes", changes: 2, ...waits },
      { label: "Delete", changes: 1, ...waits },
      { label: "Busy", changes: 1, ...waits, disabled: [true, true] },
      { label: "Refused", changes: 1, ...waits, error: true },
      { label: "Confirmed", changes: 1, disabled: [], outcome: "Confirmed", error: false },
      { label: "Cancelled", changes: 1, disabled: [], outcome: "Cancelled", error: false },
      { label: "Can be undone", changes: 1, disabled: [false], outcome: "Confirmed", error: false },
      { label: "Undo refused", changes: 1, disabled: [false], outcome: "Confirmed", error: true },
      { label: "Undone", changes: 1, disabled: [], outcome: "Undone", error: false },
    ]);
  });
});
