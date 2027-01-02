import { expect, it } from "vitest";
import { TEST_NOW } from "../apps/server/src/testApp.ts";
import { withEnzo } from "./enzo.ts";

it("opens with the dial over the whole window, and then shows Today", async () => {
  await withEnzo({ motion: true }, async ({ page }) => {
    // Runs on from here. The router waits by the page's clock before it shows "Loading…",
    // and would show nothing under the opening while that stands still.
    await page.clock.setSystemTime(TEST_NOW);
    // Today waits for its tasks until the test lets them through. So the opening can't go
    // before the test has looked at it, however slow the machine is.
    let letTasksThrough = () => {};
    const tasksMayPass = new Promise<void>((resolve) => {
      letTasksThrough = resolve;
    });
    await page.route(
      (url) => url.pathname === "/api/tasks",
      async (route) => {
        await tasksMayPass;
        await route.continue();
      },
    );
    await page.goto("/");

    const opening = page.locator('[data-slot="opening-screen"]');
    await opening.waitFor();
    expect(await opening.boundingBox()).toEqual({ x: 0, y: 0, width: 1280, height: 800 });

    // The navigation is there already, under the opening and out of the keyboard's reach.
    await page.getByText("Loading…", { exact: true }).waitFor();
    const focused = async () => {
      await page.keyboard.press("Tab");
      return page.evaluate(() => document.activeElement?.tagName);
    };
    expect(await focused()).toBe("BODY");
    expect(await opening.isVisible()).toBe(true);

    letTasksThrough();
    await opening.waitFor({ state: "detached" });
    const today = page.getByRole("heading", { level: 1, name: "Today", exact: true });
    expect(await today.isVisible()).toBe(true);
    expect(await focused()).toBe("A");
  });
});
