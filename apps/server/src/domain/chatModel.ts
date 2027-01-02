/** The model that oMLX serves on this Mac. */
export type LocalModel = {
  /** Its id, as oMLX lists it. */
  readonly id: string;
  /** Where oMLX answers on this Mac: the scheme, the host and the port, with no path. */
  readonly address: string;
};

/** What a pick of the local model is called, so that no id of Anthropic's can be taken for it. */
export function localModelPick(id: string): string {
  return `local:${id}`;
}
