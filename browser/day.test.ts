import type { Page } from "playwright";
import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

const RUN = "Run 6 miles";
const DENTIST = "Call the dentist";
const LAMP = "Order a desk lamp";

/** The button that a task is dragged by. It is disabled while an added task is being saved. */
const handleOf = (page: Page, title: string) =>
  page.getByRole("button", { name: `Move ${title}`, exact: true, disabled: false });

async function addTask(page: Page, title: string) {
  await page.getByLabel("New task for today", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await handleOf(page, title).waitFor();
}

/** Drags a task by its handle to where another one's is, and waits until the order is saved. */
async function dragTo(page: Page, title: string, other: string) {
  // Not Playwright's own `dragTo()`, which wants nothing over the target. The dragged row is.
  await handleOf(page, title).hover();
  // After the hover, which may scroll the page.
  const target = await handleOf(page, other).boundingBox();
  if (!target) {
    throw new Error(`The handle of "${other}" isn't on the page.`);
  }
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 5 });
  // The list shows a dropped order for a moment by itself, so only the answer says that it is saved.
  await Promise.all([page.waitForResponse("**/api/tasks/reorder"), page.mouse.up()]);
}

it.each([
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
])("runs a day on Today at $width by $height", async (viewport) => {
  await withEnzo({ viewport }, async ({ page }) => {
    await page.goto("/");
    for (const title of [RUN, DENTIST, LAMP]) {
      await addTask(page, title);
    }

    const card = page
      .locator('[data-slot="card"]')
      .filter({ has: page.getByRole("heading", { name: "Tasks", exact: true }) });
    const oneDone = card.getByText("1 of 3 done", { exact: true });
    // Not `check()`, which wants it checked at once.
    await card.getByRole("checkbox", { name: RUN, exact: true }).click();
    await oneDone.waitFor();

    await dragTo(page, LAMP, DENTIST);
    await oneDone.waitFor();

    await page.reload();
    await oneDone.waitFor();
    await card.getByRole("checkbox", { name: RUN, exact: true, checked: true }).waitFor();
    expect(await card.locator('[data-slot="list-row-title"]').allTextContents()).toEqual([
      RUN,
      LAMP,
      DENTIST,
    ]);
  });
});
