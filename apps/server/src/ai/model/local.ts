import type { LocalModel } from "../../domain/chatModel.ts";
import { type AnthropicOptions, createAnthropicModel } from "./anthropic.ts";
import type { ChatModel } from "./model.ts";

/** Goes where a key would when there is none. oMLX asks for one only when it is set to. */
const NO_KEY = "not-needed";

/**
 * A model that oMLX serves on this Mac, which takes requests in Anthropic's shape.
 * Nothing leaves the Mac. `fetch` stands in for the network in tests, so that none
 * calls oMLX. `key` is oMLX's own, and is left out when there is none.
 */
export function createLocalModel(
  { id, name, address }: LocalModel,
  fetch: NonNullable<AnthropicOptions["fetch"]> = globalThis.fetch,
  key = NO_KEY,
): ChatModel {
  /** Every header that a request has, whatever the SDK took from an ANTHROPIC_ setting of the shell. */
  const headers = {
    accept: "application/json",
    "anthropic-version": "2023-06-01",
    authorization: `Bearer ${key}`,
    "content-type": "application/json",
  };
  return createAnthropicModel({
    apiKey: key,
    model: id,
    baseURL: address,
    name: `Local (${id})`,
    displayName: name,
    provider: null,
    sendsDataOut: false,
    runsOnThisMac: true,
    thinking: { type: "enabled", budget_tokens: 4000 },
    fetch: (url, init) => fetch(url, { ...init, headers }),
  });
}
