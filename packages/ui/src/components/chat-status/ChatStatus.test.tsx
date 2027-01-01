import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { ChatStatus } from "./ChatStatus.tsx";

describe("ChatStatus", () => {
  it("is one muted line that a screen reader announces", () => {
    const html = renderToStaticMarkup(<ChatStatus>Reading Run a half marathon</ChatStatus>);
    const [, look, text] =
      html.match(/^<p data-slot="chat-status" role="status" class="([^"]*)">([^<]*)<\/p>$/) ?? [];

    expect(text).toBe("Reading Run a half marathon");
    expect(look?.split(" ")).toEqual(
      expect.arrayContaining(["text-muted-foreground", "text-sm", "pointer-coarse:text-base"]),
    );
  });

  it("is in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "ChatStatus")?.examples ?? [];
    expect(examples.map(({ label }) => label)).toEqual(["Reading"]);
  });
});
