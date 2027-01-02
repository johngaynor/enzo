/** The model that oMLX serves on this Mac. */
export type LocalModel = {
  /** Its id, as oMLX lists it. */
  readonly id: string;
  /** What a person calls it, such as "Gemma", or its id when the settings give no name. */
  readonly name: string;
  /** Where oMLX answers on this Mac: the scheme, the host and the port, with no path. */
  readonly address: string;
  /** The full path of the file that holds oMLX's key. It need not exist, and this is never the key itself. */
  readonly keyFile: string;
};

const LOCAL = "local:";

/** What a pick of the local model is called, so that no id of Anthropic's can be taken for it. */
export function localModelPick(id: string): string {
  return `${LOCAL}${id}`;
}

/** Whether a saved pick is of a local model other than this one, so that it can't answer. */
export function isLostPick(pick: string, localModel: LocalModel | undefined): boolean {
  return pick.startsWith(LOCAL) && (!localModel || pick !== localModelPick(localModel.id));
}
