import type { Page } from "playwright";
import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

const open = (page: Page, screen: string) =>
  page.getByRole("link", { name: screen, exact: true }).click();

it.each([
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
])("sets and clears the weekly target at $width by $height", async (viewport) => {
  await withEnzo({ viewport }, async ({ page }) => {
    await page.goto("/settings");
    const target = page.getByRole("textbox", { name: "Weekly hours target", exact: true });
    await target.fill("30");
    await target.press("Enter");
    await page.getByText("30h from Mon 8 Mar", { exact: true }).waitFor();

    await open(page, "Work");
    await page.getByText("0h 00m of 30h", { exact: true }).waitFor();

    await open(page, "Settings");
    expect(await target.inputValue()).toBe("30");
    await target.fill("");
    // The press leaves the field, which saves it.
    await open(page, "Work");
    await page.getByText("worked this week", { exact: true }).waitFor();
    expect(await page.getByText("of 30h").count()).toBe(0);
  });
});
