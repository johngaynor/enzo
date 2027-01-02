import type { ReactNode } from "react";

/** What a row of a list begins with, and doesn't show. */
const MARKER = /^[-*•] +/;
/** What a row of a numbered list begins with. The row shows it, since the list has no numbers of its own. */
const NUMBER = /^\d+[.)] /;
/** A heading of any level, and its text. */
const HEADING = /^#{1,6} +(.+)$/;

/** Bold text between two `**`, with no `**` in it and no space at either end. */
const BOLD = /\*\*(?!\s)((?:(?!\*\*).)+)(?<!\s)\*\*/g;
/** A line that is only one such text, and the colon that may follow it. */
const ONLY_BOLD = /^\*\*(?!\s)((?:(?!\*\*).)+)(?<!\s)\*\*(:?)$/;

/** A paragraph, a label, or the lines of a list. `line` is where it begins in the text. */
type Block = Item | { line: number; label: string } | { line: number; items: Item[] };
type Item = { line: number; text: string };

/**
 * The text of a line that is a label, or null when it isn't one. A heading is
 * one, without the `**` of its bold parts. So is a line that is only bold text,
 * and one colon, before or after its closing `**`, is not part of the label.
 */
function labelOf(written: string): string | null {
  const heading = written.match(HEADING)?.[1];
  if (heading !== undefined) {
    return heading.replace(BOLD, "$1");
  }
  const [, bold = "", colonAfter] = written.match(ONLY_BOLD) ?? [];
  if (!bold.endsWith(":")) {
    return bold || null;
  }
  return colonAfter ? null : bold.slice(0, -1).trimEnd() || null;
}

/**
 * Splits a text into paragraphs and labels, one for each line, and lists of
 * the lines that begin with a marker or a number. Spaces around a line don't count.
 */
function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  for (const [line, untrimmed] of text.split("\n").entries()) {
    const written = untrimmed.trim();
    if (written === "") {
      continue;
    }
    if (!MARKER.test(written) && !NUMBER.test(written)) {
      const label = labelOf(written);
      blocks.push(label === null ? { line, text: written } : { line, label });
      continue;
    }
    const item = { line, text: written.replace(MARKER, "") };
    const last = blocks.at(-1);
    if (last && "items" in last) {
      last.items.push(item);
    } else {
      blocks.push({ line, items: [item] });
    }
  }
  return blocks;
}

/** A line's text with its bold parts. A `**` that is in no pair stays as written. */
function withBold(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(BOLD)) {
    parts.push(text.slice(end, match.index), <strong key={match.index}>{match[1]}</strong>);
    end = match.index + match[0].length;
  }
  parts.push(text.slice(end));
  return parts;
}

/**
 * An answer's text as the plain paragraphs, labels and lists that a
 * `ChatAnswer` takes. Of Markdown it reads only bold text, headings and the
 * rows of lists, and shows the rest as written.
 */
export function AnswerText({ children }: { children: string }) {
  return blocksOf(children).map((block) => {
    if ("items" in block) {
      return (
        <ul key={block.line}>
          {block.items.map((item) => (
            <li key={item.line}>{withBold(item.text)}</li>
          ))}
        </ul>
      );
    }
    return (
      <p key={block.line}>
        {"label" in block ? <strong>{block.label}</strong> : withBold(block.text)}
      </p>
    );
  });
}
