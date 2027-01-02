import type { Page } from "playwright";
import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

const open = (page: Page, screen: string) =>
  page.getByRole("link", { name: screen, exact: true }).click();

const sizes = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

// The server's clock is at Wednesday 10 March 2027, 09:00.
it.each(sizes)("loses nothing with Work off and on, at $width by $height", async (viewport) => {
  await withEnzo({ viewport }, async ({ page, setTime }) => {
    const target = page.getByRole("textbox", { name: "Weekly hours target", exact: true });
    const workArea = page.getByRole("checkbox", { name: "Work area", exact: true });
    const workLink = page.getByRole("link", { name: "Work", exact: true });
    const clock = page.getByRole("region", { name: "Work clock", exact: true });

    await page.goto("/settings");
    await target.fill("30");
    await target.press("Enter");
    await page.getByText("30h from Mon 8 Mar", { exact: true }).waitFor();
    await open(page, "Work");
    await page.getByRole("button", { name: "Clock in", exact: true }).click();
    await page.getByRole("button", { name: "Clock out", exact: true }).waitFor();

    await open(page, "Settings");
    await target.waitFor();
    await workArea.click();
    await workLink.waitFor({ state: "detached" });
    expect(await target.count()).toBe(0);
    await open(page, "Today");
    await page.getByText("No tasks planned for today.", { exact: true }).waitFor();
    expect(await clock.count()).toBe(0);
    expect(await workLink.count()).toBe(0);

    await setTime(new Date(2027, 2, 10, 10, 0));
    await open(page, "Settings");
    await workArea.click();
    await target.waitFor();
    expect(await target.inputValue()).toBe("30");
    await open(page, "Today");
    await clock.getByRole("link", { name: "Clocked in since 09:00", exact: true }).waitFor();
    await open(page, "Work");
    await page.getByText("1h 00m of 30h", { exact: true }).waitFor();
  });
});

it.each(sizes)("sets and clears the weekly target at $width by $height", async (viewport) => {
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
