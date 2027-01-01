import type { Locator } from "playwright";
import { expect, it } from "vitest";
import { withEnzo } from "./enzo.ts";

const QUESTION = "What are my active goals?";
const PHONE = { width: 390, height: 844 };

/** Where something is on the page, in pixels. */
async function edges(part: Locator) {
  const box = await part.boundingBox();
  if (!box) {
    throw new Error("It doesn't show");
  }
  return { left: box.x, right: box.x + box.width, bottom: box.y + box.height };
}

it("finds a conversation again after a reload, opens it on the phone, and deletes it", async () => {
  await withEnzo({}, async ({ page }) => {
    const conversation = page.getByRole("region", { name: "Conversation" });
    const side = page.getByRole("complementary", { name: "Past conversations" });
    const answer = conversation.locator('[data-slot="chat-answer"]');

    await page.goto("/chat");
    await side.getByText("No conversations yet.").waitFor();
    await page.getByRole("textbox", { name: "Ask Enzo" }).fill(QUESTION);
    await page.getByRole("button", { name: "Send question" }).click();
    await side.getByRole("link", { name: QUESTION }).waitFor();
    await page.waitForURL(/\/chat\/\d+$/);
    // The send button is back once the answer has ended.
    await page.getByRole("button", { name: "Send question" }).waitFor();
    const [address, written] = [page.url(), await answer.innerText()];

    await page.reload();
    await side.getByRole("link", { name: QUESTION }).waitFor();
    await side.getByText("Today", { exact: true }).waitFor();
    await conversation.getByText(QUESTION, { exact: true }).waitFor();
    expect(page.url()).toBe(address);
    expect(await answer.innerText()).toBe(written);
    expect((await edges(side)).left).toBeGreaterThan((await edges(conversation)).right);

    // The phone, which asks the same server.
    const phone = await page.context().newPage();
    await phone.setViewportSize(PHONE);
    await phone.goto("/chat");
    await phone.getByRole("heading", { level: 1, name: "Chat" }).waitFor();
    await phone.locator('[data-slot="chat-layout-side"]').waitFor({ state: "hidden" });
    const openSheet = phone.getByRole("button", { name: "Past conversations" });
    const sheet = phone.getByRole("dialog", { name: "Past conversations" });
    await openSheet.click();
    const row = sheet.getByRole("link", { name: QUESTION });
    await row.waitFor();
    // It slides up first.
    await expect.poll(async () => Math.round((await edges(sheet)).bottom)).toBe(PHONE.height);

    await row.click();
    await sheet.waitFor({ state: "hidden" });
    await phone.getByRole("region", { name: "Conversation" }).getByText(QUESTION).waitFor();
    expect(phone.url()).toBe(address);

    await openSheet.click();
    await sheet.getByRole("button", { name: `Delete ${QUESTION}` }).click();
    await phone
      .getByRole("alertdialog", { name: "Delete this conversation?" })
      .getByRole("button", { name: "Delete conversation" })
      .click();
    await phone.waitForURL(/\/chat$/);
    await openSheet.click();
    await sheet.getByText("No conversations yet.").waitFor();
  });
});
