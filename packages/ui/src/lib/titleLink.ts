/**
 * How a link in the title of a `Card` or a `ListRow` looks. These go on the
 * title, since the caller's link has no class of its own.
 */
export const titleLink = [
  "[&_a]:rounded-sm [&_a]:underline-offset-3 [&_a]:outline-none [&_a]:hover:underline",
  "[&_a]:focus-visible:ring-2 [&_a]:focus-visible:ring-ring",
  "[&_a]:focus-visible:ring-offset-2 [&_a]:focus-visible:ring-offset-background",
  // A finger needs a bigger target than a mouse, and an inline link takes no height.
  "pointer-coarse:[&_a]:inline-flex pointer-coarse:[&_a]:min-h-11 pointer-coarse:[&_a]:items-center",
].join(" ");
