import type { LocalModel } from "../../domain/chatModel.ts";
import { type AnthropicOptions, createAnthropicModel } from "./anthropic.ts";
import type { ChatModel } from "./model.ts";

/** Where oMLX listens on this Mac. */
const ADDRESS = "http://127.0.0.1:8000";

/** Goes where a key would. oMLX asks for none. */
const NO_KEY = "not-needed";

/** Every header that a request has, whatever the SDK took from an ANTHROPIC_ setting of the shell. */
const HEADERS = {
  accept: "application/json",
  "anthropic-version": "2023-06-01",
  authorization: `Bearer ${NO_KEY}`,
  "content-type": "application/json",
};

/**
 * A model that oMLX serves on this Mac, which takes requests in Anthropic's shape.
 * Nothing leaves the Mac. `fetch` stands in for the network in tests, so that none
 * calls oMLX.
 */
export function createLocalModel(
  { id, name }: LocalModel,
  fetch: NonNullable<AnthropicOptions["fetch"]> = globalThis.fetch,
): ChatModel {
  return createAnthropicModel({
    apiKey: NO_KEY,
    model: id,
    baseURL: ADDRESS,
    name: `Local (${id})`,
    displayName: name,
    provider: null,
    sendsDataOut: false,
    runsOnThisMac: true,
    thinking: { type: "enabled", budget_tokens: 4000 },
    fetch: (url, init) => fetch(url, { ...init, headers: HEADERS }),
  });
}
