import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { ChatQuestion } from "./ChatQuestion.tsx";

describe("ChatQuestion", () => {
  it("shows the text as typed, on muted at the right, no wider than 80 percent", () => {
    const html = renderToStaticMarkup(<ChatQuestion>{"What is left?\nAnd by when?"}</ChatQuestion>);
    const [, look, text] =
      html.match(/^<p data-slot="chat-question" class="([^"]*)">([^<]*)<\/p>$/) ?? [];

    expect(text).toBe("What is left?\nAnd by when?");
    expect(look?.split(" ")).toEqual(
      expect.arrayContaining([
        "bg-muted",
        "ml-auto",
        "w-fit",
        "max-w-4/5",
        // Typed lines stay apart, and a long word wraps.
        "whitespace-pre-wrap",
        "wrap-anywhere",
        "text-sm",
        "pointer-coarse:text-base",
      ]),
    );
  });

  it("has its examples in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "ChatQuestion")?.examples ?? [];
    const lines = examples.map(({ label, render }) => [
      label,
      renderToStaticMarkup(render()).includes("\n"),
    ]);
    expect(lines).toEqual([
      ["One line", false],
      ["Several lines", true],
    ]);
  });
});
