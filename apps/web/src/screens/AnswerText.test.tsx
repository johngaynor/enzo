import { ChatAnswer } from "@enzo/ui";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AnswerText } from "./AnswerText.tsx";

/** The answer that the Chat screen shows for this text. */
function answerOf(text: string): Element {
  const { container } = render(
    <ChatAnswer>
      <AnswerText>{text}</AnswerText>
    </ChatAnswer>,
  );
  const answer = container.querySelector('[data-slot="chat-answer"]');
  if (!answer) {
    throw new Error("There is no answer.");
  }
  return answer;
}

describe("an answer's text", () => {
  it("shows bold text and labels above lists, with no asterisks", () => {
    const answer = answerOf(
      [
        "Today you've done **3 of the 9** tasks.",
        "**Done**",
        "- Run 5 km at an easy pace",
        "- Water the plants",
        "## Open",
        "* Mend the kitchen stool (carried over 3 times)",
      ].join("\n"),
    );

    expect(answer.textContent).not.toContain("*");
    expect([...answer.children].map((block) => block.outerHTML)).toEqual([
      "<p>Today you've done <strong>3 of the 9</strong> tasks.</p>",
      "<p><strong>Done</strong></p>",
      "<ul><li>Run 5 km at an easy pace</li><li>Water the plants</li></ul>",
      "<p><strong>Open</strong></p>",
      "<ul><li>Mend the kitchen stool (carried over 3 times)</li></ul>",
    ]);
  });

  it.each(["**Done**", "**Done:**", "**Done**:", "  **Done** "])("shows %j as a label", (text) => {
    expect(answerOf(text).innerHTML).toBe("<p><strong>Done</strong></p>");
  });

  it.each([
    "**Do",
    "Costs 2 ** 3",
    "****",
    "** x **",
    "[a link](https://example.com)",
    "`code`",
    "<b>x</b>",
    "-",
    "####### Open",
    "#Open",
  ])("shows %j as it is written", (text) => {
    const answer = answerOf(text);

    expect([...answer.children].map(({ tagName }) => tagName)).toEqual(["P"]);
    expect(answer.textContent).toBe(text);
    expect(answer.querySelector("p > *")).toBeNull();
  });

  it.each([
    {
      what: "two bold parts",
      text: "**3** of **9**",
      html: "<p><strong>3</strong> of <strong>9</strong></p>",
    },
    { what: "a third asterisk", text: "***x***", html: "<p><strong>*x</strong>*</p>" },
    {
      what: "a colon in bold text before more text",
      text: "**Note:** rest",
      html: "<p><strong>Note:</strong> rest</p>",
    },
    { what: "only a colon in bold", text: "**:**", html: "<p><strong>:</strong></p>" },
    { what: "two colons", text: "**Done:**:", html: "<p><strong>Done:</strong>:</p>" },
    {
      what: "bold text in a row",
      text: "- Run **16 km** today",
      html: "<ul><li>Run <strong>16 km</strong> today</li></ul>",
    },
    {
      what: "a row that is only bold text",
      text: "- **Done:**",
      html: "<ul><li><strong>Done:</strong></li></ul>",
    },
    {
      what: "an indented row",
      text: "- Run\n  - Rest",
      html: "<ul><li>Run</li><li>Rest</li></ul>",
    },
    {
      what: "rows with a number, which they keep",
      text: "1. First\n2) Second",
      html: "<ul><li>1. First</li><li>2) Second</li></ul>",
    },
    {
      what: "rows with each marker as one list",
      text: "- Run\n* Rest\n• Read",
      html: "<ul><li>Run</li><li>Rest</li><li>Read</li></ul>",
    },
    { what: "a heading with one #", text: "# Open", html: "<p><strong>Open</strong></p>" },
    { what: "a heading with six #", text: "###### Open", html: "<p><strong>Open</strong></p>" },
    { what: "a bold heading", text: "## **Open**", html: "<p><strong>Open</strong></p>" },
    {
      what: "a heading with a bold part and a ** with no partner",
      text: "## **Open:** now **or",
      html: "<p><strong>Open: now **or</strong></p>",
    },
    {
      what: "a heading with a colon, which it keeps",
      text: "## Open:",
      html: "<p><strong>Open:</strong></p>",
    },
  ])("shows $what", ({ text, html }) => {
    expect(answerOf(text).innerHTML).toBe(html);
  });
});
