import { CardBody, ErrorMessage } from "@enzo/ui";
import { useState } from "react";

/**
 * Why a write failed, and the card where John pressed. `frozenLine` is for a day's
 * card that has no list any more once the day is frozen, where it differs.
 */
type Failure<CardName> = { card: CardName; line: string; frozenLine?: string };

/** Why each write since the last press failed. Several can wait, and each may be refused. */
export function useCardFailures<CardName extends string | null>() {
  const [failures, setFailures] = useState<Failure<CardName>[]>([]);
  return {
    addFailure: (card: CardName, line: string, frozenLine?: string) =>
      setFailures((others) =>
        others.some((other) => other.card === card && other.line === line)
          ? others
          : [...others, { card, line, frozenLine }],
      ),
    failuresIn: (card: CardName) => failures.filter((failure) => failure.card === card),
    clearFailures: () => setFailures([]),
  };
}

export type CardFailuresProps = {
  failures: Failure<string | null>[];
  /** Whether the card says that its day is frozen. */
  frozen?: boolean;
};

/** Why the writes made in a card failed, above its list or its empty state. */
export function CardFailures({ failures, frozen = false }: CardFailuresProps) {
  return failures.length > 0 ? (
    <CardBody>
      {failures.map(({ line, frozenLine = line }) => (
        <ErrorMessage key={line}>{frozen ? frozenLine : line}</ErrorMessage>
      ))}
    </CardBody>
  ) : null;
}
