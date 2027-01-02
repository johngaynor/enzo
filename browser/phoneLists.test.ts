import type { Locator, Page } from "playwright";
import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

const TASK = "Order a desk lamp";
const INSETS = { top: 59, bottom: 34 };

/** Gives the page a phone's insets, which Chromium has none of, and tells it as a turned phone does. */
async function setInsets(page: Page, { top, bottom }: typeof INSETS) {
  await page.evaluate(
    ([top, bottom]) => {
      document.documentElement.style.setProperty("--inset-top", `${top}px`);
      document.documentElement.style.setProperty("--inset-bottom", `${bottom}px`);
      window.dispatchEvent(new Event("resize"));
    },
    [top, bottom],
  );
}

/** Which side of its button a popup is on, and how tall it may be there. */
const placeOf = (popup: Locator) =>
  popup.evaluate((element) => ({
    side: element.dataset.side,
    room: Number.parseFloat(getComputedStyle(element).getPropertyValue("--available-height")),
  }));

it("opens lists and months clear of the phone's status bar and home indicator", async () => {
  const width = 390;
  await withEnzo({ viewport: { width, height: 844 } }, async ({ page }) => {
    await page.goto("/");
    for (const title of ["Run 6 miles", "Call the dentist", TASK]) {
      await page.getByLabel("New task for today", { exact: true }).fill(title);
      await page.getByRole("button", { name: "Add task", exact: true }).click();
      await page.getByRole("button", { name: `Move ${title}`, disabled: false }).waitFor();
    }

    const more = page.getByRole("button", { name: `Open the menu for ${TASK}`, exact: true });
    const menu = page.locator('[data-slot="menu-list"]');
    const closeMenu = async () => {
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "detached" });
    };
    await more.click();
    await menu.waitFor();
    const whole = await menu.boundingBox();
    await closeMenu();
    const button = await more.boundingBox();
    if (!whole || !button) {
      throw new Error("The menu and its button must be on the page.");
    }

    // A window where the menu just fits below its button, but not above a home indicator.
    const height = Math.ceil(button.y + button.height + whole.height) + 20;
    await page.setViewportSize({ width, height });
    await more.click();
    await expect.poll(async () => (await placeOf(menu)).side).toBe("bottom");
    await closeMenu();

    await setInsets(page, INSETS);
    await more.click();
    await expect.poll(async () => (await placeOf(menu)).side).toBe("top");
    const opened = await menu.boundingBox();
    expect(opened?.height).toBe(whole.height);
    expect(opened?.y).toBeGreaterThanOrEqual(INSETS.top);
    await closeMenu();

    await page.setViewportSize({ width, height: 844 });
    await more.click();
    await page.getByRole("menuitem", { name: "Edit task", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Edit task", exact: true });
    const day = dialog.getByRole("combobox", { name: "Day", exact: true });
    const list = page.locator('[data-slot="select-list"]');

    /** Opens a popup with no insets and then with them, and checks that it has that much less room. */
    const expectLessRoom = async (opener: Locator, popup: Locator) => {
      await setInsets(page, { top: 0, bottom: 0 });
      await opener.click();
      await popup.waitFor();
      const { side, room } = await placeOf(popup);
      await page.keyboard.press("Escape");
      await popup.waitFor({ state: "hidden" });

      await setInsets(page, INSETS);
      await opener.click();
      await popup.waitFor();
      const inset = side === "top" ? INSETS.top : INSETS.bottom;
      await expect.poll(() => placeOf(popup)).toEqual({ side, room: room - inset });
    };

    await expectLessRoom(day, list);
    await page.getByRole("option", { name: "Pick a day", exact: true }).click();
    await expectLessRoom(
      dialog.getByRole("button", { name: /^Date, / }),
      page.locator('[data-slot="date-picker-popup"]'),
    );
  });
});
