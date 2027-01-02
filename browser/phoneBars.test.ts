import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

// The insets are 0 here, as in any browser but the phone's. So this shows only that they add nothing.
it("keeps the phone's two bars at the edges of the window, at their own height", async () => {
  // Low enough that Today has to scroll.
  const viewport = { width: 390, height: 400 };
  await withEnzo({ viewport }, async ({ page }) => {
    await page.goto("/");
    await page.getByRole("heading", { level: 1, name: "Today", exact: true }).waitFor();
    await page.getByLabel("New task for today", { exact: true }).waitFor();

    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight }));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(44);

    const boxOf = (slot: string) => page.locator(`[data-slot="${slot}"]`).boundingBox();
    expect(await boxOf("page-layout-top-bar")).toEqual({ x: 0, y: 0, width: 390, height: 44 });
    expect(await boxOf("page-layout-tab-bar")).toEqual({ x: 0, y: 348, width: 390, height: 52 });
  });
});
