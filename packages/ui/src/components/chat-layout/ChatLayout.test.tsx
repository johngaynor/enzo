import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { ChatLayout } from "./ChatLayout.tsx";

/** The class names of the layout, the conversation and the box's place, in the order they render. */
function renderClasses() {
  const html = renderToStaticMarkup(
    <ChatLayout label="Conversation" turns={1} box={<i>box</i>}>
      <p>What is left?</p>
    </ChatLayout>,
  );
  const match = html.match(
    /^<section data-slot="chat-layout" aria-label="Conversation" class="([^"]*)"><div class="([^"]*)"><p>What is left\?<\/p><\/div><div data-slot="chat-layout-box" class="([^"]*)"><i>box<\/i><\/div><\/section>$/,
  );
  const [layout = [], conversation = [], box = []] = (match ?? [])
    .slice(1)
    .map((names) => names.split(" "));
  return { layout, conversation, box };
}

describe("ChatLayout", () => {
  it("is a named column, 720px wide at most, that pushes the box to the bottom of the screen", () => {
    const { layout, conversation } = renderClasses();
    expect(layout).toEqual(
      expect.arrayContaining(["flex", "flex-1", "flex-col", "w-full", "max-w-180"]),
    );
    expect(conversation).toEqual(expect.arrayContaining(["flex", "flex-1", "flex-col", "gap-5"]));
  });

  it("keeps the box in view after the conversation, above the phone's tab bar", () => {
    const { box } = renderClasses();
    expect(box).toEqual(
      expect.arrayContaining(["sticky", "bottom-(--tabbar-height)", "md:bottom-0"]),
    );
    // It covers the text that scrolls under it, down to the edge of the screen.
    expect(box).toEqual(
      expect.arrayContaining(["bg-background", "-mb-6", "pb-6", "md:-mb-8", "md:pb-8"]),
    );
  });

  it("has an example in the gallery", () => {
    expect(entries.find((entry) => entry.name === "ChatLayout")?.examples).toHaveLength(1);
  });
});
