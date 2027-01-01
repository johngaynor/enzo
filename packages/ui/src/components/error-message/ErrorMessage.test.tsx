import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { TextField } from "../text-field/TextField.tsx";
import { ErrorMessage } from "./ErrorMessage.tsx";

const sentence = "Something went wrong on the server.";

/** The line with this `data-slot`: its opening tag's attributes, and what is inside it. */
function lineOf(html: string, slot: string) {
  const line = html.match(new RegExp(`<p([^>]*\\sdata-slot="${slot}"[^>]*)>(.*?)</p>`));
  const attributes = line?.[1] ?? "";
  return {
    role: attributes.match(/\srole="([^"]*)"/)?.[1],
    look: attributes.match(/\sclass="([^"]*)"/)?.[1],
    inside: line?.[2],
  };
}

describe("ErrorMessage", () => {
  it("is announced, and looks like a field's error, with its icon", () => {
    const message = lineOf(
      renderToStaticMarkup(<ErrorMessage>{sentence}</ErrorMessage>),
      "error-message",
    );
    const field = lineOf(
      renderToStaticMarkup(<TextField label="Title" error={sentence} />),
      "field-error",
    );

    expect(message.role).toBe("alert");
    expect(message.look?.split(" ")).toContain("text-destructive");
    expect(message.look).toBe(field.look);
    expect(message.inside).toMatch(/^<svg[^>]*aria-hidden="true"/);
    expect(message.inside).toContain(sentence);
    expect(message.inside).toBe(field.inside);
  });

  it("is in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "ErrorMessage")?.examples ?? [];
    const shown = examples.map(({ render }) => renderToStaticMarkup(render()));
    expect(shown).toEqual([renderToStaticMarkup(<ErrorMessage>{sentence}</ErrorMessage>)]);
  });
});
