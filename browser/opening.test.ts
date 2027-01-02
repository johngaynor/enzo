import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

it("opens with the dial over the whole window, and then shows Today", async () => {
  await withEnzo({ motion: true }, async ({ page }) => {
    await page.goto("/");

    const opening = page.locator('[data-slot="opening-screen"]');
    await opening.waitFor();
    expect(await opening.boundingBox()).toEqual({ x: 0, y: 0, width: 1280, height: 800 });

    // Today is there already, under the opening and out of the keyboard's reach.
    const today = page.getByRole("heading", { level: 1, name: "Today", exact: true });
    await today.waitFor();
    const focused = async () => {
      await page.keyboard.press("Tab");
      return page.evaluate(() => document.activeElement?.tagName);
    };
    expect(await focused()).toBe("BODY");
    expect(await opening.isVisible()).toBe(true);

    await opening.waitFor({ state: "detached" });
    expect(await today.isVisible()).toBe(true);
    expect(await focused()).toBe("A");
  });
});
