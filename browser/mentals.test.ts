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
])("loses nothing with Mentals off and on, at $width by $height", async (viewport) => {
  await withEnzo({ viewport }, async ({ page }) => {
    const open = (name: string) => page.getByRole("link", { name, exact: true }).click();
    const box = page.getByRole("checkbox", { name: "Mentals", exact: true });
    const heading = page.getByRole("heading", { level: 2, name: "Mentals", exact: true });
    const rows = page
      .locator("section")
      .filter({ has: heading })
      .locator('[data-slot="setting-row"]');
    const notShared = rows.last().getByText("Not shared", { exact: true });
    const contributorCount = rows.getByText("8 in the list", { exact: true });
    const newContributor = page.getByRole("textbox", { name: "New contributor", exact: true });
    const navigationLink = page
      .getByRole("navigation")
      .getByRole("link", { name: "Mentals", exact: true });
    const onToday = page.getByRole("region", { name: "Stress check-in", exact: true });
    // The phone's tab bar never has Mentals.
    const linksWhileOn = viewport.width < 768 ? 0 : 1;

    await page.goto("/mentals");
    await page.getByRole("button", { name: "Stress 3 of 5", exact: true }).click();
    await page.getByRole("button", { name: "Save check-in", exact: true }).click();
    await page.getByRole("img", { name: "Stress 3 of 5", exact: true }).first().waitFor();

    await open("Settings");
    await notShared.waitFor();
    await contributorCount.waitFor();
    expect(await rows.count()).toBe(3);
    expect(await newContributor.count()).toBe(1);
    expect(await navigationLink.count()).toBe(linksWhileOn);
    await box.click();
    await notShared.waitFor({ state: "detached" });
    expect(await rows.count()).toBe(1);
    expect(await newContributor.count()).toBe(0);
    expect(await navigationLink.count()).toBe(0);
    await open("Today");
    await page.getByText("No tasks planned for today.", { exact: true }).waitFor();
    expect(await onToday.count()).toBe(0);

    await open("Settings");
    await box.click();
    await notShared.waitFor();
    await contributorCount.waitFor();
    expect(await navigationLink.count()).toBe(linksWhileOn);
    await open("Today");
    await onToday
      .getByText("Last stress check-in at 09:00, level 3 · 1 today", { exact: true })
      .waitFor();
  });
});

it.each([
  { width: 390, height: 844, side: "What is relieving it", line: "Relieving: Commuting by train" },
  { width: 1280, height: 800, side: "What is adding to it", line: "Adding: Commuting by train" },
])("adds a contributor in Settings to pick under $side, at $width by $height", async (row) => {
  const { side, line, ...viewport } = row;
  await withEnzo({ viewport }, async ({ page }) => {
    const heading = page.getByRole("heading", { level: 2, name: "Mentals", exact: true });
    const card = page.locator("section").filter({ has: heading });

    await page.goto("/settings");
    const count = card.getByText("8 in the list", { exact: true });
    await count.waitFor();
    // The count is as small and muted as the row's caption, and a hairline parts the field from the list.
    const lookOf = (element: Element) => {
      const { fontSize, fontWeight, color } = getComputedStyle(element);
      return { fontSize, fontWeight, color };
    };
    const caption = card.getByText("One list serves both sides.");
    expect(await count.evaluate(lookOf)).toEqual(await caption.evaluate(lookOf));
    const foot = card.locator('[data-slot="card-body"]');
    expect(await foot.evaluate((body) => getComputedStyle(body).borderTopWidth)).toBe("1px");
    await card
      .getByRole("textbox", { name: "New contributor", exact: true })
      .fill("Commuting by train");
    await card.getByRole("button", { name: "Add contributor", exact: true }).click();
    await card.getByText("9 in the list", { exact: true }).waitFor();
    await card
      .getByRole("listitem")
      .last()
      .getByText("Commuting by train", { exact: true })
      .waitFor();

    // By links alone, with no reload. The phone's tab bar has no Mentals.
    await page.getByRole("link", { name: "Today", exact: true }).click();
    await page
      .getByRole("region", { name: "Stress check-in", exact: true })
      .getByRole("link", { name: "Mentals", exact: true })
      .click();
    await page.getByRole("button", { name: "Stress 4 of 5", exact: true }).click();
    await page
      .getByRole("group", { name: side, exact: true })
      .getByRole("button", { name: "Commuting by train", exact: true })
      .click();
    await page.getByRole("button", { name: "Save check-in", exact: true }).click();
    await page.getByRole("listitem").getByText(line, { exact: true }).waitFor();
  });
});

it.each([
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
])("removes a contributor that a check-in keeps, at $width by $height", async (viewport) => {
  await withEnzo({ viewport }, async ({ page }) => {
    const open = (name: string) => page.getByRole("link", { name, exact: true }).click();
    const choice = (side: string, name: string) =>
      page
        .getByRole("group", { name: side, exact: true })
        .getByRole("button", { name, exact: true });
    const checkIn = page.getByRole("listitem").getByText("Relieving: Training", { exact: true });

    await page.goto("/mentals");
    await page.getByRole("button", { name: "Stress 2 of 5", exact: true }).click();
    await choice("What is relieving it", "Training").click();
    await page.getByRole("button", { name: "Save check-in", exact: true }).click();
    await checkIn.waitFor();

    await open("Settings");
    await page.getByText("8 in the list", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Open the menu for Training", exact: true }).click();
    await page.getByRole("menuitem", { name: "Remove contributor", exact: true }).click();
    await page
      .getByRole("alertdialog", { name: "Remove this contributor?", exact: true })
      .getByRole("button", { name: "Remove contributor", exact: true })
      .click();
    await page.getByText("7 in the list", { exact: true }).waitFor();

    // By links alone, with no reload. The phone's tab bar has no Mentals.
    await open("Today");
    await page
      .getByRole("region", { name: "Stress check-in", exact: true })
      .getByRole("link", { name: "Mentals", exact: true })
      .click();
    await checkIn.waitFor();
    for (const side of ["What is adding to it", "What is relieving it"]) {
      await choice(side, "Work").waitFor();
      expect(await choice(side, "Training").count()).toBe(0);
    }
  });
});

it.each([
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
])("renames a contributor, also on an earlier check-in, at $width by $height", async (viewport) => {
  await withEnzo({ viewport }, async ({ page }) => {
    const open = (name: string) => page.getByRole("link", { name, exact: true }).click();
    const choice = (side: string, name: string) =>
      page
        .getByRole("group", { name: side, exact: true })
        .getByRole("button", { name, exact: true });
    const row = (text: string) => page.getByRole("listitem").getByText(text, { exact: true });

    await page.goto("/mentals");
    await page.getByRole("button", { name: "Stress 2 of 5", exact: true }).click();
    await choice("What is relieving it", "Training").click();
    await page.getByRole("button", { name: "Save check-in", exact: true }).click();
    await row("Relieving: Training").waitFor();

    await open("Settings");
    await page.getByRole("button", { name: "Open the menu for Training", exact: true }).click();
    await page.getByRole("menuitem", { name: "Rename contributor", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Rename contributor", exact: true });
    await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Exercise");
    await dialog.getByRole("button", { name: "Rename contributor", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await row("Exercise").waitFor();
    await page.getByText("8 in the list", { exact: true }).waitFor();
    expect(await row("Training").count()).toBe(0);

    // By links alone, with no reload. The phone's tab bar has no Mentals.
    await open("Today");
    await page
      .getByRole("region", { name: "Stress check-in", exact: true })
      .getByRole("link", { name: "Mentals", exact: true })
      .click();
    await row("Relieving: Exercise").waitFor();
    for (const side of ["What is adding to it", "What is relieving it"]) {
      await choice(side, "Exercise").waitFor();
      expect(await choice(side, "Training").count()).toBe(0);
    }
  });
});

it.each([
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
])("keeps a frozen week's stress through a rename, at $width by $height", async (viewport) => {
  await withEnzo({ viewport }, async ({ page, setTime }) => {
    // Wider than the phone, with no space to wrap at.
    const name = "Commute".repeat(10);
    const openWeek = async (mark: string) => {
      await page.goto("/snapshots?kind=weekly&period=2027-03-08");
      await page.getByText(mark, { exact: true }).waitFor();
      const stress = page
        .locator('[data-slot="frozen-record-section"]')
        .filter({ has: page.getByRole("heading", { level: 2, name: "Stress", exact: true }) });
      const text = await stress.innerText();
      const { scrollWidth, clientWidth } = await page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        return { scrollWidth, clientWidth };
      });
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
      return text;
    };

    // Weeks are saved only from the first day with a task on.
    await page.goto("/");
    await page.getByLabel("New task for today").fill("Run 5 miles");
    await page.getByRole("button", { name: "Add task", exact: true }).click();
    await page
      .getByRole("button", { name: "Open the menu for Run 5 miles", exact: true })
      .waitFor();
    await page.goto("/settings");
    await page.getByRole("textbox", { name: "New contributor", exact: true }).fill(name);
    await page.getByRole("button", { name: "Add contributor", exact: true }).click();
    await page.getByText("9 in the list", { exact: true }).waitFor();
    await page.goto("/mentals");
    await page.getByRole("button", { name: "Stress 4 of 5", exact: true }).click();
    await page
      .getByRole("group", { name: "What is adding to it", exact: true })
      .getByRole("button", { name, exact: true })
      .click();
    await page.getByRole("button", { name: "Save check-in", exact: true }).click();
    await page.getByRole("listitem").getByText(`Adding: ${name}`, { exact: true }).waitFor();

    const open = await openWeek("Not yet frozen. Freezes Mon 15 Mar, 12:00");
    for (const text of ["1 check-in", "level 4", name, "Adding 1 · Relieving 0"]) {
      expect(open).toContain(text);
    }

    await setTime(new Date(2027, 2, 15, 12, 1));
    await page.goto("/settings");
    await page.getByRole("button", { name: `Open the menu for ${name}`, exact: true }).click();
    await page.getByRole("menuitem", { name: "Rename contributor", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Rename contributor", exact: true });
    await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Train");
    await dialog.getByRole("button", { name: "Rename contributor", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await page.getByRole("listitem").getByText("Train", { exact: true }).waitFor();

    expect(await openWeek("Frozen Mon 15 Mar, 12:00")).toBe(open);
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
