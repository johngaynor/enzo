const BULLET = "- ";

/** A paragraph, or the lines of a list. `line` is where it begins in the text. */
type Block = { line: number; text: string } | { line: number; items: Item[] };
type Item = { line: number; text: string };

/** Splits a text into paragraphs, one for each line, and lists of the lines that begin with "- ". */
function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  for (const [line, written] of text.split("\n").entries()) {
    if (written.trim() === "") {
      continue;
    }
    if (!written.startsWith(BULLET)) {
      blocks.push({ line, text: written });
      continue;
    }
    const item = { line, text: written.slice(BULLET.length) };
    const last = blocks.at(-1);
    if (last && "items" in last) {
      last.items.push(item);
    } else {
      blocks.push({ line, items: [item] });
    }
  }
  return blocks;
}

/** An answer's text as the plain paragraphs and lists that a `ChatAnswer` takes. */
export function AnswerText({ children }: { children: string }) {
  return blocksOf(children).map((block) =>
    "items" in block ? (
      <ul key={block.line}>
        {block.items.map((item) => (
          <li key={item.line}>{item.text}</li>
        ))}
      </ul>
    ) : (
      <p key={block.line}>{block.text}</p>
    ),
  );
}
