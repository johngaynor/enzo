import type { Page } from "playwright";
import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

const DONE = "Run 5 miles";
const UNFINISHED = "Stretch for ten minutes";

const menuOf = (page: Page, title: string) =>
  page.getByRole("button", { name: `Open the menu for ${title}`, exact: true });

async function addTask(page: Page, title: string) {
  await page.getByLabel("New task for today").fill(title);
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  // Only a saved task has a menu.
  await menuOf(page, title).waitFor();
}

/** Loads the Yesterday screen afresh, and opens the daily snapshot from there. */
async function openYesterdaysSnapshot(page: Page) {
  await page.goto("/yesterday");
  await page.getByRole("link", { name: "Open daily snapshot", exact: true }).click();
  const record = page.locator('[data-slot="frozen-record"]');
  await record.waitFor();
  return record;
}

// The server's clock is at Wednesday 10 March 2027.
it("keeps a frozen daily snapshot as it was when one of its tasks is deleted", async () => {
  await withEnzo({}, async ({ page, setTime }) => {
    await page.goto("/");
    await addTask(page, DONE);
    await addTask(page, UNFINISHED);
    await page.getByRole("checkbox", { name: DONE, exact: true }).click();
    // The row shows it done at once. The week is read again only when the server has saved it.
    await page.getByText("1 of 2 tasks done so far. Not yet frozen.", { exact: true }).waitFor();

    await setTime(new Date(2027, 2, 11, 12, 1));
    const record = await openYesterdaysSnapshot(page);
    const headline = record.locator('[data-slot="frozen-record-heading"]');
    await headline.getByText("1 of 2", { exact: true }).waitFor();
    await headline.getByText("tasks done", { exact: true }).waitFor();
    await record.getByText("Frozen Thu 11 Mar, 12:00", { exact: true }).waitFor();
    const listed = (title: string) =>
      record
        .locator('[data-slot="fact-list"]')
        .filter({ has: page.getByRole("heading", { name: title, exact: true }) })
        .getByRole("listitem");
    expect(await listed("Done").allInnerTexts()).toEqual([DONE]);
    const carriedOver = listed("Carried over or moved");
    await carriedOver.getByText(UNFINISHED, { exact: true }).waitFor();
    await carriedOver.getByText("Carried over to Thu 11 Mar", { exact: true }).waitFor();
    const before = await record.innerText();

    await page.goto("/");
    await menuOf(page, UNFINISHED).click();
    await page.getByRole("menuitem", { name: "Delete task", exact: true }).click();
    await page
      .getByRole("alertdialog", { name: "Delete this task?" })
      .getByRole("button", { name: "Delete task", exact: true })
      .click();
    // It was today's only task. Its row goes only when the server has deleted it.
    const noTasks = page.getByText("No tasks planned for today.", { exact: true });
    await noTasks.waitFor();
    await page.reload();
    await noTasks.waitFor();

    const after = await openYesterdaysSnapshot(page);
    expect(await after.innerText()).toBe(before);
  });
});
