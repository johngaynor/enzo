import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

// The server's clock is at Wednesday 10 March 2027, 09:00.
it("shows a check-in saved on the phone on the Mac within 10 seconds, with no reload", async () => {
  await withEnzo({ viewport: { width: 1280, height: 800 } }, async ({ page: mac }) => {
    await mac.goto("/mentals");
    await mac.getByText("No check-ins today.", { exact: true }).waitFor();

    const phone = await mac.context().newPage();
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto("/mentals");
    await phone.getByRole("button", { name: "Stress 4 of 5", exact: true }).click();
    const press = (side: string, name: string) =>
      phone
        .getByRole("group", { name: side, exact: true })
        .getByRole("button", { name, exact: true })
        .click();
    await press("What is adding to it", "Work");
    await press("What is relieving it", "Training");
    await phone.getByRole("textbox", { name: "Note (optional)" }).fill("Two calls ran over");
    await phone.getByRole("button", { name: "Save check-in", exact: true }).click();

    const row = mac.getByRole("listitem").filter({ hasText: "Two calls ran over" });
    await row.waitFor({ timeout: 10_000 });
    await row.getByText("09:00", { exact: true }).waitFor();
    await row.getByRole("img", { name: "Stress 4 of 5", exact: true }).waitFor();
    await row.getByText("Adding: Work", { exact: true }).waitFor();
    await row.getByText("Relieving: Training", { exact: true }).waitFor();
    expect(await mac.getByText("No check-ins today.", { exact: true }).count()).toBe(0);

    const heading = mac.getByRole("heading", { name: "This week", exact: true });
    const week = mac.locator("section").filter({ has: heading });
    await week.getByText("1 check-in", { exact: true }).waitFor();
    await week.getByText("level 4", { exact: true }).waitFor();
  });
});

it.each([
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
])("opens Mentals from Today, which shows the check-in, at $width by $height", async (viewport) => {
  await withEnzo({ viewport }, async ({ page }) => {
    // The rail has a link named Mentals too, so the row's own are found in its card.
    const card = page.getByRole("region", { name: "Stress check-in", exact: true });
    const openFromRow = async (name: "Mentals" | "Check in") => {
      await card.getByRole("link", { name, exact: true }).click();
      await page.getByRole("heading", { level: 1, name: "Mentals", exact: true }).waitFor();
      expect(new URL(page.url()).pathname).toBe("/mentals");
    };
    const openToday = () => page.getByRole("link", { name: "Today", exact: true }).click();

    await page.goto("/");
    await card.getByText("No stress check-ins today", { exact: true }).waitFor();
    await openFromRow("Mentals");

    await openToday();
    await openFromRow("Check in");
    await page.getByRole("button", { name: "Stress 3 of 5", exact: true }).click();
    await page.getByRole("button", { name: "Save check-in", exact: true }).click();
    // This week's card says "1 check-in" too.
    const heading = page.getByRole("heading", { name: "Today's check-ins", exact: true });
    const checkIns = page.locator("section").filter({ has: heading });
    await checkIns.getByText("1 check-in", { exact: true }).waitFor();

    await openToday();
    await card
      .getByText("Last stress check-in at 09:00, level 3 · 1 today", { exact: true })
      .waitFor();
  });
});
