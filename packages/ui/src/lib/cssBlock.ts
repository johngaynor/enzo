/**
 * For tests that read a stylesheet: what is inside the first block that starts
 * with `opening {` in `text`, other blocks included.
 */
export function block(text: string, opening: string): string {
  const start = text.indexOf(`${opening} {`);
  if (start === -1) return "";
  const from = text.indexOf("{", start) + 1;
  let depth = 1;
  let to = from;
  while (depth > 0 && to < text.length) {
    if (text[to] === "{") depth += 1;
    if (text[to] === "}") depth -= 1;
    to += 1;
  }
  return text.slice(from, to - 1);
}
