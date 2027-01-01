import { CardBody, ErrorMessage } from "@enzo/ui";

/** Why the writes made in a card failed, above its list or its empty state. Each line is there once. */
export function CardFailures({ lines }: { lines: string[] }) {
  return lines.length > 0 ? (
    <CardBody>
      {lines.map((line) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
    </CardBody>
  ) : null;
}
