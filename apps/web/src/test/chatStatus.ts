import type { ChatStatus, KeyState, ModelChoice } from "@enzo/shared";

/** The made-up path of the key file. */
export const KEY_FILE = "/made-up/home/.enzo/anthropic-key";

/** The models that John can pick from. */
export const MODELS: ModelChoice[] = [
  { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6" },
  { id: "claude-opus-5-6", name: "Claude Opus 5.6" },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
];

const standIn = {
  name: "Scripted stand-in",
  displayName: "Scripted stand-in",
  provider: null,
  sendsDataOut: false,
  runsOnThisMac: false,
  keyFile: KEY_FILE,
  models: MODELS,
  canTranscribe: false,
};

/** What the server says of the chat's model, for each state the key can be in. */
export const chatStatuses: Record<KeyState, ChatStatus> = {
  present: {
    name: "Claude (claude-sonnet-5-6)",
    displayName: "Claude Sonnet 5.6",
    provider: "Anthropic",
    sendsDataOut: true,
    runsOnThisMac: false,
    keyState: "present",
    keyFile: KEY_FILE,
    models: MODELS,
    canTranscribe: false,
  },
  missing: { ...standIn, keyState: "missing" },
  unusable: { ...standIn, keyState: "unusable" },
};

/** The model on this Mac, as a choice. */
export const GEMMA: ModelChoice = {
  id: "local:made-up/gemma",
  name: "Gemma",
  runsOnThisMac: true,
};

/** What the server says while the model on this Mac answers, with no key. */
export const gemmaStatus: ChatStatus = {
  ...chatStatuses.missing,
  name: "Local (made-up/gemma)",
  displayName: "Gemma",
  runsOnThisMac: true,
  models: [...MODELS, GEMMA],
};
