import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { ChatAnswer } from "./ChatAnswer.tsx";

/** The classes of the part with this `data-slot`, or none when it isn't there. */
const classesOf = (html: string, slot: string) =>
  html
    .match(new RegExp(`data-slot="${slot}" class="([^"]*)"`))?.[1]
    ?.replaceAll("&amp;", "&")
    .replaceAll("&gt;", ">")
    .split(" ") ?? [];

describe("ChatAnswer", () => {
  it("shows its children as plain text, with no ground, edge or padding", () => {
    const html = renderToStaticMarkup(
      <ChatAnswer>
        <p>Two deliverables are left.</p>
      </ChatAnswer>,
    );
    expect(html).toMatch(
      /^<div data-slot="chat-answer" class="[^"]*"><p>Two deliverables are left.<\/p><\/div>$/,
    );
    const classes = classesOf(html, "chat-answer");
    expect(classes).toEqual(expect.arrayContaining(["text-sm", "pointer-coarse:text-base"]));
    expect(classes.filter((name) => /^(bg-|border|p[xytrbl]?-)/.test(name))).toEqual([]);
  });

  it("parts the items of a plain list by hairlines, each a name with its detail at the right", () => {
    const html = renderToStaticMarkup(
      <ChatAnswer>
        <ul>
          <li>Run the race</li>
        </ul>
      </ChatAnswer>,
    );
    expect(html).toContain("<ul><li>Run the race</li></ul>");
    expect(classesOf(html, "chat-answer")).toEqual(
      expect.arrayContaining([
        "[&_ul]:divide-y",
        "[&_ul]:border-y",
        "[&_li]:flex-wrap",
        "[&_li]:justify-between",
        "[&_li>span:first-child]:font-medium",
        "[&_li>span+span]:text-muted-foreground",
      ]),
    );
  });

  it("shows bold text in medium weight, and an item that holds some as one run of text", () => {
    const html = renderToStaticMarkup(
      <ChatAnswer>
        <ul>
          <li>
            Run <strong>16 km</strong> today
          </li>
        </ul>
      </ChatAnswer>,
    );
    expect(classesOf(html, "chat-answer")).toEqual(
      expect.arrayContaining(["[&_strong]:font-medium", "[&_li:has(>strong)]:block"]),
    );
  });

  it("shows its source last, small and muted, and nothing without one", () => {
    const html = renderToStaticMarkup(
      <ChatAnswer source="From: your goals">
        <p>The goal is on pace.</p>
      </ChatAnswer>,
    );
    expect(html).toMatch(
      /<\/p><p data-slot="chat-answer-source"[^>]*>From: your goals<\/p><\/div>$/,
    );
    expect(classesOf(html, "chat-answer-source")).toEqual(
      expect.arrayContaining(["text-xs", "text-muted-foreground"]),
    );

    const without = renderToStaticMarkup(<ChatAnswer>Nothing is planned.</ChatAnswer>);
    expect(without).toContain("Nothing is planned.</div>");
    expect(without).not.toContain("chat-answer-source");
  });

  it("has its examples in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "ChatAnswer")?.examples ?? [];
    const shown = examples.map(({ label, render }) => {
      const html = renderToStaticMarkup(render());
      return {
        label,
        list: html.includes("<ul>"),
        labelled: html.includes("</strong></p><ul>"),
        source: html.includes("chat-answer-source"),
      };
    });
    expect(shown).toEqual([
      { label: "With a source", list: false, labelled: false, source: true },
      { label: "With a list", list: true, labelled: false, source: true },
      { label: "With labels", list: true, labelled: true, source: true },
      { label: "Without a source", list: false, labelled: false, source: false },
    ]);
  });
});
