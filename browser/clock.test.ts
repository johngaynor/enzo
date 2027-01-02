import type { Locator } from "playwright";
import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

// The server's clock is at Wednesday 10 March 2027, 09:00.
it.each([
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
])("clocks in and out, the same on Work and Today, at $width by $height", async (viewport) => {
  await withEnzo({ viewport }, async ({ page, setTime }) => {
    const heading = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });
    const open = async (name: "Today" | "Work") => {
      await page.getByRole("link", { name, exact: true }).click();
      await heading(name).waitFor();
    };
    const openToday = () => open("Today");
    const card = page.getByRole("region", { name: "Work clock", exact: true });

    /** Checks that this button stands at the right end of the clock's row, beside its title. */
    const expectAtTheRight = async (name: string) => {
      const edges = (part: Locator) =>
        part.evaluate((element) => {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          return { left, right, top, bottom };
        });
      const button = await edges(card.getByRole("button", { name, exact: true }));
      const title = await edges(card.getByRole("link"));
      const row = await edges(card.getByRole("listitem"));
      const around = await edges(card);
      expect(button.left).toBeGreaterThanOrEqual(title.right);
      expect(button.top).toBeGreaterThanOrEqual(row.top);
      expect(button.bottom).toBeLessThanOrEqual(row.bottom);
      expect(button.right).toBeLessThanOrEqual(around.right);
      expect(button.right).toBeGreaterThanOrEqual(around.right - 20);
    };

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

    await expectAtTheRight("Clock out");
    await card.getByRole("button", { name: "Clock out", exact: true }).click();
    await card.getByRole("link", { name: "Clocked out at 10:37", exact: true }).waitFor();
    await expectAtTheRight("Clock in");
    await open("Work");
    await page.getByText("Clocked out at 10:37", { exact: true }).waitFor();

    await openToday();
    await setTime(new Date(2027, 2, 11, 10, 40));
    await card.getByRole("button", { name: "Clock in", exact: true }).click();
    await card.getByRole("link", { name: "Clocked in since 10:40", exact: true }).waitFor();
    await open("Work");
    await page.getByText("Clocked in since 10:40", { exact: true }).waitFor();
  });
});
