import type { Locator, Page } from "playwright";
import { it } from "vitest";
import { withEnzo } from "./enzo.ts";

const GOAL = "Run a half marathon";

/** Picks a day in an empty date field, in the month that it opens at. */
async function pickDay(page: Page, label: string, day: string) {
  await page.getByRole("button", { name: `${label}, Pick a day`, exact: true }).click();
  await page
    .getByRole("dialog", { name: label, exact: true })
    .getByRole("button", { name: day, exact: true })
    .click();
}

async function addDeliverable(page: Page, card: Locator, title: string, due: string) {
  await card.getByRole("button", { name: "Add deliverable" }).click();
  const dialog = page.getByRole("dialog", { name: "Add deliverable" });
  await dialog.getByLabel("Title").fill(title);
  await pickDay(page, "Start date", "Wed 10 Mar");
  await pickDay(page, "Due date", due);
  await dialog.getByRole("button", { name: "Add deliverable" }).click();
  await card.getByRole("link", { name: title, exact: true }).waitFor();
}

// The server's clock is at Wednesday 10 March 2027.
it("plans a goal with two deliverables, finishes one, and sees it on pace", async () => {
  await withEnzo({}, async ({ page }) => {
    await page.goto("/goals");

    await page.getByRole("button", { name: "Add goal" }).click();
    const dialog = page.getByRole("dialog", { name: "Add goal" });
    await dialog.getByLabel("Title").fill(GOAL);
    await pickDay(page, "Target date", "Sun 28 Mar");
    await dialog.getByRole("button", { name: "Add goal" }).click();

    const card = page
      .locator('[data-slot="card"]')
      .filter({ has: page.getByRole("heading", { name: GOAL, exact: true }) });
    await addDeliverable(page, card, "Run 10 miles", "Wed 17 Mar");
    await addDeliverable(page, card, "Run 12 miles", "Wed 24 Mar");

    // Not `check()`, which wants it checked at once. It changes when the server has answered.
    await card.getByRole("checkbox", { name: "Run 10 miles" }).click();
    await card.getByText("1 of 2", { exact: true }).waitFor();
    await card.getByText("On pace", { exact: true }).waitFor();

    await page.getByRole("link", { name: "Timeline", exact: true }).click();
    await page
      .locator('[data-slot="timeline-row"]')
      .filter({ has: page.getByRole("link", { name: GOAL, exact: true }) })
      .getByText("On pace", { exact: true })
      .waitFor();
  });
});
