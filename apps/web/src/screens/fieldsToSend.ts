/**
 * The fields of a form to send: only those that were changed, since the list may be
 * older than what the server has. What the last try sent goes too, as it may have
 * been saved.
 */
export function fieldsToSend<Fields extends object>(
  form: Fields,
  saved: NoInfer<Fields>,
  lastSent: object = {},
): Partial<Fields> {
  const names = (Object.keys(form) as (keyof Fields)[]).filter(
    (name) => name in lastSent || form[name] !== saved[name],
  );
  return Object.fromEntries(names.map((name) => [name, form[name]])) as Partial<Fields>;
}
