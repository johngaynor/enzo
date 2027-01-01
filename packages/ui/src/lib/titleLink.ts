/** The focus ring of a link that the caller brings with no class of its own. */
const linkFocus = [
  "[&_a]:rounded-sm [&_a]:outline-none",
  "[&_a]:focus-visible:ring-2 [&_a]:focus-visible:ring-ring",
  "[&_a]:focus-visible:ring-offset-2 [&_a]:focus-visible:ring-offset-background",
].join(" ");

const underlineOnHover = "[&_a]:underline-offset-3 [&_a]:hover:underline";

/**
 * The focus ring and the touch height of a link that the caller brings with no
 * class of its own. These go on the element around it.
 */
export const linkTarget = [
  linkFocus,
  // A finger needs a bigger target than a mouse, and an inline link takes no height.
  "pointer-coarse:[&_a]:inline-flex pointer-coarse:[&_a]:min-h-11 pointer-coarse:[&_a]:items-center",
].join(" ");

/**
 * How a link in a value of a `DetailList` or the caption of a `Card` looks. It is always
 * underlined, since the text in its place is otherwise plain. These go on the element around it.
 */
export const valueLink = `${linkTarget} [&_a]:underline [&_a]:decoration-input [&_a]:underline-offset-3`;

/** How a link in the title of a `Card` or a `ListRow` looks. These go on the title. */
export const titleLink = `${linkTarget} ${underlineOnHover}`;

/**
 * A title on one line, as text or a link, that ends in an ellipsis where it doesn't fit.
 * A link cuts its own text, since the title would cut off its focus ring too. It stays a
 * block for a finger, since text in a flex box gets no ellipsis.
 */
export const oneLineTitle = [
  "truncate has-[a]:overflow-visible",
  linkFocus,
  "[&_a]:block [&_a]:truncate pointer-coarse:[&_a]:leading-11",
  underlineOnHover,
].join(" ");
