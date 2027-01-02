import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { defineChatTool } from "./ai/tools/tool.ts";
import { buildTestApp } from "./testApp.ts";

describe("the backup folder of a test app", () => {
  const made: string[] = [];

  function makeFolder(prefix: string): string {
    const folder = mkdtempSync(join(tmpdir(), prefix));
    made.push(folder);
    return folder;
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    for (const folder of made.splice(0)) {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("is gone with all that is in it once the app has closed", async () => {
    const { app, backupDir } = await buildTestApp();
    writeFileSync(join(backupDir, "enzo-2027-03-10.db"), "made up");

    await app.close();

    expect(existsSync(backupDir)).toBe(false);
  });

  it("is left alone when the test handed it in", async () => {
    const backupDir = makeFolder("enzo-handed-in-");
    const file = join(backupDir, "enzo-2027-03-10.db");
    writeFileSync(file, "made up");
    const { app } = await buildTestApp({ backupDir });

    await app.close();

    expect(existsSync(file)).toBe(true);
  });

  it("is gone when the app can't be built", async () => {
    const temp = makeFolder("enzo-test-app-");
    vi.stubEnv("TMPDIR", temp);
    const writer = defineChatTool({
      name: "delete_goal",
      description: "Deletes a goal.",
      access: "write",
      data: "plans",
      input: z.strictObject({}),
      status: () => "Deleting",
      run: () => ({ text: "Gone", source: "your goals" }),
    });

    await expect(buildTestApp({ tools: [writer] })).rejects.toThrow("delete_goal");

    // The key's folder shows that the app's folders were made in here.
    const left = readdirSync(temp).map((name) => name.slice(0, -6));
    expect(left).toEqual(["enzo-key-"]);
  });
});
