import { Card, EmptyState, PageHeader } from "@enzo/ui";

/** A placeholder, until the card for this screen fills it. */
export function SnapshotsScreen() {
  return (
    <>
      <PageHeader title="Snapshots" />
      <Card>
        <EmptyState>Nothing to show here yet.</EmptyState>
      </Card>
    </>
  );
}
