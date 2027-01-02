import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { OpeningScreen } from "./OpeningScreen.tsx";

const classesOf = (attributes = "") => attributes.match(/class="([^"]*)"/)?.[1]?.split(" ") ?? [];

it("covers the window with the dial and the word, and says one thing to a screen reader", () => {
  const html = renderToStaticMarkup(<OpeningScreen />);
  const [, root, hidden, dial, word, spoken] =
    html.match(
      /^<div\b([^>]*)><div\b([^>]*)><svg\b([^>]*)>.*<\/svg><span\b([^>]*)>Enzo<\/span><\/div><span class="sr-only">([^<]*)<\/span><\/div>$/,
    ) ?? [];

  expect(root).toContain('role="status"');
  expect(classesOf(root)).toEqual(
    expect.arrayContaining([
      "fixed",
      "inset-0",
      // Above the toasts and the dialogs, at 50.
      "z-60",
      "bg-background",
      "items-center",
      "justify-center",
      // iOS writes the time in white there, also in light mode.
      "before:fixed",
      "before:inset-x-0",
      "before:top-0",
      "before:h-[env(safe-area-inset-top)]",
      "before:bg-status-bar",
    ]),
  );

  expect(hidden).toContain('aria-hidden="true"');
  expect(dial).toContain('data-slot="dial"');
  expect(dial).toContain("data-startup");
  expect(classesOf(dial)).toContain("size-24");
  expect(classesOf(word)).toEqual(expect.arrayContaining(["text-2xl", "font-semibold"]));
  expect(spoken).toBe("Opening Enzo");
});
