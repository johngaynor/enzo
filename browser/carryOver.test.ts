import type { Page } from "playwright";
import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

/** The card with this heading. */
const cardOf = (page: Page, heading: string) =>
  page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByRole("heading", { name: heading, exact: true }) });

/** Adds a task on Today, and waits until the server has saved it. */
async function addTask(page: Page, title: string) {
  await page.getByLabel("New task for today").fill(title);
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  // Only a saved row can be moved.
  await page.getByRole("button", { name: `Move ${title}`, exact: true }).waitFor();
}

// A checked box shows before the server has saved it. So each test waits for a count
// of the server's before it moves the clock or loads a page.

it("carries the unfinished tasks past midnight, and not the done one", async () => {
  await withEnzo({}, async ({ page, setTime }) => {
    await page.goto("/");
    await addTask(page, "Run 6 miles");
    await addTask(page, "Call the dentist");
    await addTask(page, "Order a desk lamp");
    await page.getByRole("checkbox", { name: "Run 6 miles" }).click();
    await cardOf(page, "This week")
      .getByText("1 of 3 tasks done so far. Not yet frozen.", { exact: true })
      .waitFor();

    await setTime(new Date(2027, 2, 11, 0, 1));
    await page.reload();

    const tasks = cardOf(page, "Tasks");
    await tasks.getByText("0 of 2 done", { exact: true }).waitFor();
    expect(await tasks.locator('[data-slot="list-row-title"]').allTextContents()).toEqual([
      "Call the dentist",
      "Order a desk lamp",
    ]);
    expect(await tasks.locator('[data-slot="list-row-detail"]').allTextContents()).toEqual([
      "Carried over 1 time",
      "Carried over 1 time",
    ]);
  });
});

it("fixes yesterday's list in the morning, until noon freezes it", async () => {
  await withEnzo({ now: new Date(2027, 2, 9, 9, 0) }, async ({ page, setTime }) => {
    await page.goto("/");
    await addTask(page, "Call the dentist");

    await setTime(new Date(2027, 2, 10, 9, 0));
    await page.reload();
    await cardOf(page, "Tasks")
      .getByRole("listitem")
      .filter({ has: page.getByRole("checkbox", { name: "Call the dentist" }) })
      .getByText("Carried over 1 time", { exact: true })
      .waitFor();

    await page.getByRole("link", { name: "Open yesterday" }).click();
    // Today has a box of this name too, until Yesterday has opened.
    await page.getByRole("heading", { name: "Yesterday", exact: true }).waitFor();
    await page.getByRole("checkbox", { name: "Call the dentist" }).click();
    await cardOf(page, "Tue 9 Mar so far")
      .getByRole("listitem")
      .filter({ hasText: "Tasks done" })
      .getByText("1", { exact: true })
      .waitFor();

    await page.goto("/");
    await page.getByText("No tasks planned for today.", { exact: true }).waitFor();

    await setTime(new Date(2027, 2, 10, 12, 1));
    await page.goto("/yesterday");
    await page
      .getByText("Yesterday is frozen. Nothing here can be changed.", { exact: true })
      .waitFor();
  });
});
