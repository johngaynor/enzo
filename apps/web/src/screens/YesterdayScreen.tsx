import { Card, EmptyState, PageHeader } from "@enzo/ui";

/** A placeholder, until the card for this screen fills it. */
export function YesterdayScreen() {
  return (
    <>
      <PageHeader title="Yesterday" />
      <Card>
        <EmptyState>Nothing to show here yet.</EmptyState>
      </Card>
    </>
  );
}
