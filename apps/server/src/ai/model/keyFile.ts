import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { AnthropicKeySchema } from "@enzo/shared";

/** Reads the key from its file, or says that there is no file, or that it is no use. */
export function readKey(keyFile: string): { text: string } | "none" | "unusable" {
  let text: string;
  try {
    text = readFileSync(keyFile, "utf8").trim();
  } catch (error) {
    const isMissing = error instanceof Error && "code" in error && error.code === "ENOENT";
    return isMissing ? "none" : "unusable";
  }
  // A key that no header can hold would be quoted in the error that fetch throws.
  return AnthropicKeySchema.safeParse(text).success ? { text } : "unusable";
}

/** Where a key is written before it takes the place of the one that is there. */
const newFileOf = (keyFile: string) => `${keyFile}.new`;

/**
 * Puts a key in its file in place of the one that is there, for this Mac's user alone
 * to read. The file gets its name only once it is whole, so nobody reads half a key.
 * Nothing waits in between, so two saves never mix.
 */
export function saveKey(keyFile: string, key: string): void {
  const newFile = newFileOf(keyFile);
  try {
    mkdirSync(dirname(keyFile), { recursive: true });
    // The mode counts only for a file that is made here, so one left behind goes first.
    rmSync(newFile, { force: true });
    writeFileSync(newFile, key, { flag: "wx", mode: 0o600, flush: true });
    renameSync(newFile, keyFile);
  } catch (error) {
    try {
      rmSync(newFile, { force: true });
    } catch {
      // Why the save failed says more.
    }
    throw error;
  }
}

/** Deletes the key's file, if there is one, and what a save that was cut short left of a key. */
export function removeKey(keyFile: string): void {
  rmSync(newFileOf(keyFile), { force: true });
  rmSync(keyFile, { force: true });
}
