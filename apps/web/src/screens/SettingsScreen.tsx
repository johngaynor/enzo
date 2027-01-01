import { Card, EmptyState, PageHeader } from "@enzo/ui";

/** A placeholder, until the card for this screen fills it. */
export function SettingsScreen() {
  return (
    <>
      <PageHeader title="Settings" />
      <Card>
        <EmptyState>Nothing to show here yet.</EmptyState>
      </Card>
    </>
  );
}
