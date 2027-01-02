import type { ChatStatus, KeyState } from "@enzo/shared";

/** The made-up path of the key file. */
export const KEY_FILE = "/made-up/home/.enzo/anthropic-key";

const standIn = {
  name: "Scripted stand-in",
  displayName: "Scripted stand-in",
  provider: null,
  sendsDataOut: false,
  keyFile: KEY_FILE,
};

/** What the server says of the chat's model, for each state the key can be in. */
export const chatStatuses: Record<KeyState, ChatStatus> = {
  present: {
    name: "Claude (claude-sonnet-5-6)",
    displayName: "Claude Sonnet 5.6",
    provider: "Anthropic",
    sendsDataOut: true,
    keyState: "present",
    keyFile: KEY_FILE,
  },
  missing: { ...standIn, keyState: "missing" },
  unusable: { ...standIn, keyState: "unusable" },
};
