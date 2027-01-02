/**
 * All the text that a part of the page shows. Base UI's progress holds an "x" that
 * nobody sees, which makes a screen reader read its label.
 */
export function textOf(part: HTMLElement) {
  const shown = part.cloneNode(true) as HTMLElement;
  for (const unseen of shown.querySelectorAll(
    '[data-slot="progress-bar"] > [role="presentation"]',
  )) {
    unseen.remove();
  }
  return shown.textContent;
}
