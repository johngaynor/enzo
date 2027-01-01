import { Card, EmptyState, PageHeader } from "@enzo/ui";

/** A placeholder, until the card for this screen fills it. */
export function GoalsScreen() {
  return (
    <>
      <PageHeader title="Goals" />
      <Card>
        <EmptyState>Nothing to show here yet.</EmptyState>
      </Card>
    </>
  );
}
