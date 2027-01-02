import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { List, ListRow } from "../list-row/ListRow.tsx";
import { MoneyField, type MoneyFieldProps } from "./MoneyField.tsx";

const notAnAmount = "Enter an amount, such as 1,284.30.";

/** A field that keeps what is typed, as a screen does. */
function Example({
  first = "",
  ...props
}: Omit<MoneyFieldProps, "value" | "onValueChange"> & { first?: string }) {
  const [value, setValue] = useState(first);
  return <MoneyField {...props} value={value} onValueChange={setValue} />;
}

export const moneyFieldGallery: GalleryEntry = {
  name: "MoneyField",
  summary: "Asks for an amount in dollars and cents, or a percentage beside such amounts.",
  examples: [
    {
      label: "Empty",
      render: () => <Example label="Cash" />,
    },
    {
      label: "Filled",
      render: () => <Example label="Cash" first="4,210.55" />,
    },
    {
      label: "With a hidden label",
      render: () => (
        <div className="w-full">
          <List>
            <ListRow
              title="Northfield Checking"
              after={<Example label="Northfield Checking" hideLabel first="4,210.55" />}
            />
            <ListRow
              title="Summit Card"
              after={<Example label="Summit Card" hideLabel first="12,84" error={notAnAmount} />}
            />
          </List>
        </div>
      ),
    },
    {
      label: "With a unit",
      render: () => <Example label="Savings rate" unit="%" first="20" />,
    },
    {
      label: "With a hint",
      render: () => (
        <Example label="Cash" hint="What is in the wallet and the jar." first="120.00" />
      ),
    },
    {
      label: "With an error",
      render: () => <Example label="Cash" first="12,84" error={notAnAmount} />,
    },
    {
      label: "Disabled",
      render: () => <Example label="Cash" first="120.00" disabled />,
    },
  ],
};
