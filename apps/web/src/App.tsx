import { dayOf } from "@enzo/shared";
import { Button } from "@enzo/ui";

export type AppProps = {
  /** The clock. Tests pass their own. */
  now?: Date;
};

/** A placeholder screen that proves the web app, the UI package and the shared package are wired up. */
export function App({ now = new Date() }: AppProps) {
  return (
    <main>
      <h1>Enzo</h1>
      <p>Today is {dayOf(now)}.</p>
      <Button>Add task</Button>
    </main>
  );
}
