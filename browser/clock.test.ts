import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

// The server's clock is at Wednesday 10 March 2027, 09:00.
it.each([
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
])("shows a clock in on Work at the top of Today at $width by $height", async (viewport) => {
  await withEnzo({ viewport }, async ({ page, setTime }) => {
    const heading = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });
    const openToday = async () => {
      await page.getByRole("link", { name: "Today", exact: true }).click();
      await heading("Today").waitFor();
    };
    const card = page.getByRole("region", { name: "Work clock", exact: true });

    await page.goto("/work");
    await page.getByRole("button", { name: "Clock in", exact: true }).click();
    await page.getByRole("button", { name: "Clock out", exact: true }).waitFor();

    await openToday();
    await card.getByRole("link", { name: "Clocked in since 09:00", exact: true }).click();
    await heading("Work").waitFor();
    await page.getByText("Clocked in since 09:00", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Clock out", exact: true }).waitFor();

    // The next day, when the row has its longest words.
    await openToday();
    await setTime(new Date(2027, 2, 11, 10, 37));
    await card
      .getByRole("link", { name: "Clocked in since Wed 10 Mar, 09:00", exact: true })
      .waitFor();
    await card.getByText("25h 37m this session · 10h 37m today", { exact: true }).waitFor();
    const { scrollWidth, clientWidth } = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return { scrollWidth, clientWidth };
    });
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);

    // The card's own edge is the only line above the row.
    const line = await card
      .getByRole("list")
      .evaluate((list) => getComputedStyle(list).borderTopWidth);
    expect(line).toBe("0px");
  });
});
