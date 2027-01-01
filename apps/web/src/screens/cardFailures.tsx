import { CardBody, ErrorMessage } from "@enzo/ui";
import { useState } from "react";

/** Why a write failed, and the card where John pressed. */
type Failure<CardName> = { card: CardName; line: string };

/** Why each write since the last press failed. Several can wait, and each may be refused. */
export function useCardFailures<CardName extends string>() {
  const [failures, setFailures] = useState<Failure<CardName>[]>([]);
  return {
    addFailure: (card: CardName, line: string) =>
      setFailures((others) =>
        others.some((other) => other.card === card && other.line === line)
          ? others
          : [...others, { card, line }],
      ),
    failuresIn: (card: CardName) => failures.filter((failure) => failure.card === card),
    clearFailures: () => setFailures([]),
  };
}

/** Why the writes made in a card failed, above its list or its empty state. */
export function CardFailures({ failures }: { failures: Failure<string>[] }) {
  return failures.length > 0 ? (
    <CardBody>
      {failures.map(({ line }) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
    </CardBody>
  ) : null;
}
