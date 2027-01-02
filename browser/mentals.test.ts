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
  });
});
